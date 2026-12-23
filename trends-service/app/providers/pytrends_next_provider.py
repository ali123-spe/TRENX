from datetime import datetime, timedelta, timezone
import json
from typing import Any, Callable, Dict, List, Optional
from pytrends_next import ResponseError, TooManyRequestsError, TrendReq

from ..core.config import Settings
from ..core.resilience import (
    CircuitBreaker,
    RequestThrottler,
    TTLCache,
    TrendsMetrics,
    TrendsRequestQueue,
    execute_with_backoff,
    parse_retry_after_seconds,
)
from ..models.schemas import (
    CapabilitiesResponse,
    FilterOption,
    RegionInterestPoint,
    RelatedQueriesBundle,
    RelatedQueryItem,
    RelatedTopicItem,
    RelatedTopicsBundle,
    SuggestionItem,
    TrendsPayload,
    TrendTimePoint,
    utc_now_iso,
)
from .base import TrendsProvider

SUPPORTED_TIMEFRAMES: Dict[str, str] = {
    "now 1-d": "Past 24 Hours",
    "now 7-d": "Past 7 Days",
    "today 1-m": "Past 30 Days",
    "today 3-m": "Past 3 Months",
    "today 6-m": "Past 6 Months",
    "today 12-m": "Past 12 Months",
}

SUPPORTED_SEARCH_TYPES: Dict[str, str] = {
    "": "Web Search",
    "images": "Image Search",
    "news": "News Search",
    "youtube": "YouTube Search",
    "froogle": "Google Shopping",
}

SUPPORTED_RESOLUTIONS: Dict[str, str] = {
    "COUNTRY": "Country",
    "REGION": "Region / State",
    "DMA": "Metro (DMA)",
    "CITY": "City",
}


def _to_records(data: Any) -> List[Dict[str, Any]]:
    """Normalize pytrends-next output (list[dict] or pandas.DataFrame) to list[dict]."""
    if data is None:
        return []
    if isinstance(data, list):
        return [dict(row) for row in data if isinstance(row, dict)]
    if hasattr(data, "empty") and getattr(data, "empty"):
        return []
    if hasattr(data, "reset_index") and hasattr(data, "to_dict"):
        return data.reset_index().to_dict("records")
    return []


def _clamp_interest(val: Any) -> int:
    try:
        num = int(round(float(val)))
    except (TypeError, ValueError):
        return 0
    return max(0, min(100, num))


def _resolve_timeframe(timeframe: str) -> str:
    """Translate 'today 6-m' into an explicit YYYY-MM-DD YYYY-MM-DD window for pytrends-next."""
    if timeframe == "today 6-m":
        end = datetime.now(timezone.utc).date()
        start = end - timedelta(days=180)
        return f"{start.isoformat()} {end.isoformat()}"
    return timeframe


class PyTrendsNextProvider(TrendsProvider):
    provider_name = "pytrends-next"

    def __init__(
        self,
        settings: Settings,
        cache: Optional[TTLCache] = None,
        throttler: Optional[RequestThrottler] = None,
        circuit_breaker: Optional[CircuitBreaker] = None,
        metrics: Optional[TrendsMetrics] = None,
        queue: Optional[TrendsRequestQueue] = None,
        client_factory: Optional[Callable[[], TrendReq]] = None,
    ) -> None:
        self._settings = settings
        self._cache = cache or TTLCache(
            ttl_seconds=settings.cache_ttl_seconds,
            db_path=settings.cache_db_path,
            deserializer=lambda raw: TrendsPayload.model_validate(raw),
        )
        self._throttler = throttler or RequestThrottler(
            min_interval_seconds=settings.min_request_interval_seconds
        )
        self._circuit_breaker = circuit_breaker or CircuitBreaker(
            failure_threshold=settings.circuit_breaker_threshold,
            cooldown_seconds=settings.circuit_breaker_cooldown_seconds,
        )
        self._metrics = metrics or TrendsMetrics()
        self._queue = queue or TrendsRequestQueue(self._throttler)
        self._client_factory = client_factory or (
            lambda: TrendReq(
                hl="en-US",
                tz=0,
                timeout=(5, settings.timeout_seconds),
                retries=0,  # handled by execute_with_backoff
            )
        )

    def get_diagnostics(self) -> Dict[str, Any]:
        return {
            "provider": self.provider_name,
            "cache_entries": self._cache.size(),
            "cache_ttl_seconds": self._settings.cache_ttl_seconds,
            "circuit_breaker": self._circuit_breaker.status(),
            "metrics": self._metrics.snapshot(),
        }

    def get_capabilities(self) -> CapabilitiesResponse:
        return CapabilitiesResponse(
            provider=self.provider_name,
            timeframes=[
                FilterOption(value=k, label=v, supported=True)
                for k, v in SUPPORTED_TIMEFRAMES.items()
            ],
            search_types=[
                FilterOption(value=k, label=v, supported=True)
                for k, v in SUPPORTED_SEARCH_TYPES.items()
            ],
            resolutions=[
                FilterOption(value=k, label=v, supported=True)
                for k, v in SUPPORTED_RESOLUTIONS.items()
            ],
            max_compare_keywords=5,
            notes=(
                "Values represent Google Trends relative search interest (0-100), "
                "not absolute monthly search volume."
            ),
        )

    def _validate_filters(
        self, timeframe: str, gprop: str, resolution: str = "REGION"
    ) -> Optional[str]:
        if timeframe not in SUPPORTED_TIMEFRAMES:
            return f"Unsupported timeframe '{timeframe}'."
        if gprop not in SUPPORTED_SEARCH_TYPES:
            return f"Unsupported search type '{gprop}'."
        if resolution not in SUPPORTED_RESOLUTIONS:
            return f"Unsupported region resolution '{resolution}'."
        return None

    def _cache_key(self, op: str, params: Dict[str, Any]) -> str:
        return f"{op}:{json.dumps(params, sort_keys=True)}"

    def _run_upstream(self, key: str, fn: Callable[[TrendReq], Any]) -> Any:
        allowed, remaining = self._circuit_breaker.allow_request()
        if not allowed:
            raise TooManyRequestsError(
                f"Circuit breaker open for Google Trends cooldown ({remaining}s remaining)."
            )

        def _queued_call() -> Any:
            # Do not retry HTTP 429 responses. The circuit breaker must control
            # recovery so a single HALF_OPEN probe cannot turn into a retry burst.
            try:
                return execute_with_backoff(
                    lambda: fn(self._client_factory()),
                    max_retries=self._settings.max_retries,
                    backoff_base_seconds=self._settings.backoff_base_seconds,
                    retryable_exceptions=(ResponseError, TimeoutError, OSError),
                )
            except TooManyRequestsError as exc:
                self._metrics.inc("rate_limit_429_count")
                self._circuit_breaker.record_429(
                    parse_retry_after_seconds(exc)
                )
                raise

        try:
            result = self._queue.run_coalesced(
                key, _queued_call, metrics=self._metrics
            )
            self._circuit_breaker.record_success()
            return result
        except Exception:
            # If the HALF_OPEN probe failed for a non-429 reason, release it
            # and start a fresh cooldown rather than leaving recovery stuck.
            self._circuit_breaker.record_failure()
            raise

    def _unavailable(self, reason: str, data: Any = None) -> TrendsPayload[Any]:
        return TrendsPayload(
            status="unavailable",
            data_state="UNAVAILABLE",
            provider=self.provider_name,
            retrieved_at=utc_now_iso(),
            cached=False,
            stale=False,
            reason=reason,
            data=data,
        )

    def _execute_cached(
        self,
        key: str,
        fetcher: Callable[[], TrendsPayload[Any]],
        error_prefix: str,
    ) -> TrendsPayload[Any]:
        self._metrics.inc("total_requests")
        lookup = self._cache.get_with_meta(key)

        if lookup is not None and not lookup.is_stale:
            self._metrics.inc("cache_hits")
            return lookup.value.model_copy(
                update={"data_state": "CACHED", "cached": True, "stale": False}
            )

        # Stale cache hit: return immediately without blocking UI, and schedule async refresh
        if lookup is not None and lookup.is_stale:
            self._metrics.inc("stale_hits")
            def _bg_refresh() -> None:
                try:
                    fresh = fetcher()
                    if fresh.status == "ok":
                        self._cache.set(key, fresh)
                except Exception:
                    pass

            # _run_upstream performs the breaker check and reserves the
            # HALF_OPEN probe. Avoid checking here as well, or the same
            # background refresh would consume its own recovery permission.
            self._queue.schedule_background(key, _bg_refresh, metrics=self._metrics)

            return lookup.value.model_copy(
                update={
                    "data_state": "CACHED",
                    "cached": True,
                    "stale": True,
                    "reason": (
                        "Showing cached/stale Trends data from "
                        f"{lookup.value.retrieved_at} while refreshing in background."
                    ),
                }
            )

        self._metrics.inc("cache_misses")
        try:
            fresh = fetcher()
            if fresh.status == "ok":
                live_payload = fresh.model_copy(update={"data_state": "LIVE"})
                self._cache.set(key, live_payload)
                return live_payload
            return fresh
        except TooManyRequestsError as exc:
            return self._unavailable(
                str(exc) or "Upstream Google Trends rate limit (HTTP 429) exceeded after retries."
            )
        except Exception as exc:
            return self._unavailable(f"{error_prefix}: {exc}")

    def get_interest_over_time(
        self,
        keywords: List[str],
        timeframe: str,
        geo: str,
        cat: int,
        gprop: str,
    ) -> TrendsPayload[List[TrendTimePoint]]:
        err = self._validate_filters(timeframe, gprop)
        if err:
            return self._unavailable(err)

        key = self._cache_key(
            "iot",
            {"keywords": keywords, "timeframe": timeframe, "geo": geo, "cat": cat, "gprop": gprop},
        )
        resolved_tf = _resolve_timeframe(timeframe)

        def _fetch_payload() -> TrendsPayload[List[TrendTimePoint]]:
            def _fetch(client: TrendReq) -> Any:
                client.build_payload(
                    keywords, cat=cat, timeframe=resolved_tf, geo=geo, gprop=gprop
                )
                return client.interest_over_time()

            raw = self._run_upstream(key, _fetch)
            records = _to_records(raw)
            if not records:
                return self._unavailable(
                    "Google Trends returned no timeline data for the selected filters."
                )

            points: List[TrendTimePoint] = []
            for row in records:
                date_val = row.get("date")
                date_str = (
                    date_val.isoformat()
                    if hasattr(date_val, "isoformat")
                    else str(date_val)
                )
                values = {kw: _clamp_interest(row.get(kw, 0)) for kw in keywords}
                points.append(
                    TrendTimePoint(
                        date=date_str,
                        values=values,
                        is_partial=bool(row.get("isPartial", False)),
                    )
                )

            return TrendsPayload[List[TrendTimePoint]](
                status="ok",
                provider=self.provider_name,
                retrieved_at=utc_now_iso(),
                cached=False,
                stale=False,
                data=points,
            )

        return self._execute_cached(key, _fetch_payload, "Trends provider error")

    def get_interest_by_region(
        self,
        keywords: List[str],
        timeframe: str,
        geo: str,
        cat: int,
        gprop: str,
        resolution: str,
    ) -> TrendsPayload[List[RegionInterestPoint]]:
        err = self._validate_filters(timeframe, gprop, resolution)
        if err:
            return self._unavailable(err)

        key = self._cache_key(
            "ibr",
            {
                "keywords": keywords,
                "timeframe": timeframe,
                "geo": geo,
                "cat": cat,
                "gprop": gprop,
                "resolution": resolution,
            },
        )
        resolved_tf = _resolve_timeframe(timeframe)

        def _fetch_payload() -> TrendsPayload[List[RegionInterestPoint]]:
            def _fetch(client: TrendReq) -> Any:
                client.build_payload(
                    keywords, cat=cat, timeframe=resolved_tf, geo=geo, gprop=gprop
                )
                return client.interest_by_region(
                    resolution=resolution, inc_low_vol=False, inc_geo_code=True
                )

            raw = self._run_upstream(key, _fetch)
            records = _to_records(raw)
            if not records:
                return self._unavailable(
                    "Google Trends returned no regional breakdown for the selected filters."
                )

            regions: List[RegionInterestPoint] = []
            for row in records:
                name = str(row.get("geoName", "")).strip()
                if not name:
                    continue
                values = {kw: _clamp_interest(row.get(kw, 0)) for kw in keywords}
                if any(v > 0 for v in values.values()):
                    regions.append(
                        RegionInterestPoint(
                            region=name,
                            geo_code=row.get("geoCode"),
                            values=values,
                        )
                    )

            regions.sort(
                key=lambda r: max(r.values.values()) if r.values else 0, reverse=True
            )
            return TrendsPayload[List[RegionInterestPoint]](
                status="ok",
                provider=self.provider_name,
                retrieved_at=utc_now_iso(),
                cached=False,
                stale=False,
                data=regions[:50],
            )

        return self._execute_cached(key, _fetch_payload, "Trends regional provider error")

    def get_related_queries(
        self,
        keyword: str,
        timeframe: str,
        geo: str,
        cat: int,
        gprop: str,
    ) -> TrendsPayload[RelatedQueriesBundle]:
        err = self._validate_filters(timeframe, gprop)
        if err:
            return self._unavailable(err)

        key = self._cache_key(
            "rq",
            {"keyword": keyword, "timeframe": timeframe, "geo": geo, "cat": cat, "gprop": gprop},
        )
        resolved_tf = _resolve_timeframe(timeframe)

        def _fetch_payload() -> TrendsPayload[RelatedQueriesBundle]:
            def _fetch(client: TrendReq) -> Any:
                client.build_payload(
                    [keyword], cat=cat, timeframe=resolved_tf, geo=geo, gprop=gprop
                )
                return client.related_queries()

            raw = self._run_upstream(key, _fetch)
            kw_bucket = (raw or {}).get(keyword, {}) if isinstance(raw, dict) else {}
            top_records = _to_records(kw_bucket.get("top"))
            rising_records = _to_records(kw_bucket.get("rising"))

            if not top_records and not rising_records:
                return self._unavailable(
                    "No related queries returned by Google Trends for this keyword and filter set."
                )

            bundle = RelatedQueriesBundle(
                top=[
                    RelatedQueryItem(
                        query=str(r.get("query", "")), value=r.get("value", 0)
                    )
                    for r in top_records[:25]
                    if r.get("query")
                ],
                rising=[
                    RelatedQueryItem(
                        query=str(r.get("query", "")), value=r.get("value", 0)
                    )
                    for r in rising_records[:25]
                    if r.get("query")
                ],
            )
            return TrendsPayload[RelatedQueriesBundle](
                status="ok",
                provider=self.provider_name,
                retrieved_at=utc_now_iso(),
                cached=False,
                stale=False,
                data=bundle,
            )

        return self._execute_cached(key, _fetch_payload, "Related queries provider error")

    def get_related_topics(
        self,
        keyword: str,
        timeframe: str,
        geo: str,
        cat: int,
        gprop: str,
    ) -> TrendsPayload[RelatedTopicsBundle]:
        err = self._validate_filters(timeframe, gprop)
        if err:
            return self._unavailable(err)

        key = self._cache_key(
            "rt",
            {"keyword": keyword, "timeframe": timeframe, "geo": geo, "cat": cat, "gprop": gprop},
        )
        resolved_tf = _resolve_timeframe(timeframe)

        def _fetch_payload() -> TrendsPayload[RelatedTopicsBundle]:
            def _fetch(client: TrendReq) -> Any:
                client.build_payload(
                    [keyword], cat=cat, timeframe=resolved_tf, geo=geo, gprop=gprop
                )
                return client.related_topics()

            raw = self._run_upstream(key, _fetch)
            kw_bucket = (raw or {}).get(keyword, {}) if isinstance(raw, dict) else {}
            top_records = _to_records(kw_bucket.get("top"))
            rising_records = _to_records(kw_bucket.get("rising"))

            if not top_records and not rising_records:
                return self._unavailable(
                    "No related topics returned by Google Trends for this keyword and filter set."
                )

            bundle = RelatedTopicsBundle(
                top=[
                    RelatedTopicItem(
                        topic_title=str(r.get("topic_title", "")),
                        topic_type=str(r.get("topic_type", "Topic")),
                        value=r.get("formattedValue") or r.get("value", 0),
                    )
                    for r in top_records[:25]
                    if r.get("topic_title")
                ],
                rising=[
                    RelatedTopicItem(
                        topic_title=str(r.get("topic_title", "")),
                        topic_type=str(r.get("topic_type", "Topic")),
                        value=r.get("formattedValue") or r.get("value", 0),
                    )
                    for r in rising_records[:25]
                    if r.get("topic_title")
                ],
            )
            return TrendsPayload[RelatedTopicsBundle](
                status="ok",
                provider=self.provider_name,
                retrieved_at=utc_now_iso(),
                cached=False,
                stale=False,
                data=bundle,
            )

        return self._execute_cached(key, _fetch_payload, "Related topics provider error")

    def get_suggestions(self, keyword: str) -> TrendsPayload[List[SuggestionItem]]:
        key = self._cache_key("sug", {"keyword": keyword.lower().strip()})

        def _fetch_payload() -> TrendsPayload[List[SuggestionItem]]:
            raw = self._run_upstream(key, lambda client: client.suggestions(keyword))
            items = [
                SuggestionItem(
                    mid=str(r.get("mid", "")),
                    title=str(r.get("title", "")),
                    type=str(r.get("type", "Topic")),
                )
                for r in (raw or [])
                if isinstance(r, dict) and r.get("title")
            ]
            if not items:
                return self._unavailable("No topic suggestions returned by Google Trends.")

            return TrendsPayload[List[SuggestionItem]](
                status="ok",
                provider=self.provider_name,
                retrieved_at=utc_now_iso(),
                cached=False,
                stale=False,
                data=items[:20],
            )

        return self._execute_cached(key, _fetch_payload, "Suggestions provider error")
