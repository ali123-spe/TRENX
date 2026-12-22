import sys
from pathlib import Path
import threading
import time

from fastapi.testclient import TestClient
from pytrends_next import TooManyRequestsError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import Settings
from app.core.resilience import (
    CircuitBreaker,
    RequestThrottler,
    TTLCache,
    TrendsMetrics,
    TrendsRequestQueue,
    execute_with_backoff,
)
from app.main import app
from app.providers.pytrends_next_provider import PyTrendsNextProvider


class FakeTrendReq:
    def __init__(self, raise_429: bool = False, counter: dict | None = None, delay: float = 0.0):
        self.raise_429 = raise_429
        self.counter = counter
        self.delay = delay
        self.kw_list = []

    def build_payload(self, kw_list, cat=0, timeframe="today 12-m", geo="", gprop=""):
        self.kw_list = kw_list

    def interest_over_time(self):
        if self.counter is not None:
            self.counter["calls"] = self.counter.get("calls", 0) + 1
        if self.delay > 0:
            time.sleep(self.delay)
        if self.raise_429:
            raise TooManyRequestsError("429")
        return [
            {"date": "2026-01-01", self.kw_list[0]: 42, "isPartial": False},
            {"date": "2026-01-08", self.kw_list[0]: 150, "isPartial": True},
        ]

    def interest_by_region(self, resolution="COUNTRY", inc_low_vol=False, inc_geo_code=False):
        if self.raise_429:
            raise TooManyRequestsError("429")
        return [
            {"geoName": "United States", "geoCode": "US", self.kw_list[0]: 100},
            {"geoName": "India", "geoCode": "IN", self.kw_list[0]: 64},
        ]

    def related_queries(self):
        if self.raise_429:
            raise TooManyRequestsError("429")
        kw = self.kw_list[0]
        return {
            kw: {
                "top": [{"query": f"{kw} guide", "value": 100}],
                "rising": [{"query": f"{kw} 2026", "value": "Breakout"}],
            }
        }

    def related_topics(self):
        if self.raise_429:
            raise TooManyRequestsError("429")
        kw = self.kw_list[0]
        return {
            kw: {
                "top": [{"topic_title": "Search engine optimization", "topic_type": "Topic", "value": 100}],
                "rising": [],
            }
        }

    def suggestions(self, keyword):
        return [{"mid": "/m/01", "title": keyword, "type": "Topic"}]


def test_ttl_cache_hit_and_expiry():
    now = {"t": 100.0}
    cache = TTLCache(ttl_seconds=60, clock_fn=lambda: now["t"])
    cache.set("k1", {"ok": True})

    hit = cache.get_with_meta("k1")
    assert hit is not None and hit.is_stale is False
    assert cache.get("k1") == {"ok": True}

    now["t"] = 165.0
    expired = cache.get_with_meta("k1")
    assert expired is not None and expired.is_stale is True
    assert cache.get("k1") is None


def test_backoff_retries_and_succeeds():
    attempts = {"count": 0}

    def flaky():
        attempts["count"] += 1
        if attempts["count"] < 3:
            raise TooManyRequestsError("429")
        return "ok"

    slept = []
    result = execute_with_backoff(
        flaky,
        max_retries=3,
        backoff_base_seconds=0.1,
        retryable_exceptions=(TooManyRequestsError,),
        sleep_fn=lambda d: slept.append(d),
    )
    assert result == "ok"
    assert len(slept) == 2


def test_duplicate_request_coalescing_and_concurrent_queue():
    queue = TrendsRequestQueue(RequestThrottler(0.0))
    metrics = TrendsMetrics()
    active = {"count": 0, "max_active": 0}
    calls = {"count": 0}
    lock = threading.Lock()

    def slow_upstream():
        with lock:
            active["count"] += 1
            active["max_active"] = max(active["max_active"], active["count"])
            calls["count"] += 1
        time.sleep(0.05)
        with lock:
            active["count"] -= 1
        return "shared-result"

    results = []
    threads = [
        threading.Thread(
            target=lambda: results.append(queue.run_coalesced("same-key", slow_upstream, metrics))
        )
        for _ in range(5)
    ]
    for th in threads:
        th.start()
    for th in threads:
        th.join()

    assert results == ["shared-result"] * 5
    assert calls["count"] == 1
    assert active["max_active"] == 1
    assert metrics.snapshot()["coalesced_requests"] == 4


def test_provider_clamps_and_caches_interest(tmp_path):
    settings = Settings(
        min_request_interval_seconds=0.0,
        max_retries=1,
        backoff_base_seconds=0.01,
        cache_db_path=str(tmp_path / "clamps_cache.db"),
    )
    provider = PyTrendsNextProvider(
        settings=settings,
        throttler=RequestThrottler(0.0),
        client_factory=lambda: FakeTrendReq(raise_429=False),
    )
    first = provider.get_interest_over_time(["ai seo"], "today 12-m", "US", 0, "")
    assert first.status == "ok"
    assert first.data_state == "LIVE"
    assert first.metric_type == "relative_interest_0_100"
    assert first.cached is False
    assert first.stale is False
    assert first.data is not None
    assert first.data[0].values["ai seo"] == 42
    assert first.data[1].values["ai seo"] == 100  # clamped from 150

    second = provider.get_interest_over_time(["ai seo"], "today 12-m", "US", 0, "")
    assert second.data_state == "CACHED"
    assert second.cached is True
    assert second.stale is False


def test_persistent_sqlite_cache_survives_restart(tmp_path):
    db_file = str(tmp_path / "trends_persist.db")
    settings = Settings(
        min_request_interval_seconds=0.0,
        max_retries=0,
        backoff_base_seconds=0.001,
        cache_ttl_seconds=86400,
        cache_db_path=db_file,
    )

    provider1 = PyTrendsNextProvider(
        settings=settings,
        throttler=RequestThrottler(0.0),
        client_factory=lambda: FakeTrendReq(raise_429=False),
    )
    live = provider1.get_interest_over_time(["industrial iot"], "today 12-m", "IN", 0, "")
    assert live.status == "ok"
    assert live.data_state == "LIVE"

    # Simulate service restart with upstream now returning HTTP 429
    provider2 = PyTrendsNextProvider(
        settings=settings,
        throttler=RequestThrottler(0.0),
        client_factory=lambda: FakeTrendReq(raise_429=True),
    )
    restored = provider2.get_interest_over_time(["industrial iot"], "today 12-m", "IN", 0, "")
    assert restored.status == "ok"
    assert restored.data_state == "CACHED"
    assert restored.cached is True
    assert restored.retrieved_at == live.retrieved_at


def test_stale_data_fallback_serves_last_successful_labeled_stale():
    now = {"t": 1000.0}
    cache = TTLCache(ttl_seconds=60, clock_fn=lambda: now["t"])
    state = {"raise_429": False}
    settings = Settings(min_request_interval_seconds=0.0, max_retries=0, backoff_base_seconds=0.001)
    provider = PyTrendsNextProvider(
        settings=settings,
        cache=cache,
        throttler=RequestThrottler(0.0),
        circuit_breaker=CircuitBreaker(failure_threshold=2, cooldown_seconds=100.0, clock_fn=lambda: now["t"]),
        client_factory=lambda: FakeTrendReq(raise_429=state["raise_429"]),
    )

    live = provider.get_interest_over_time(["scada"], "today 12-m", "IN", 0, "")
    assert live.status == "ok"
    assert live.stale is False

    # Expire cache and simulate upstream 429
    now["t"] = 1100.0
    state["raise_429"] = True
    stale_res = provider.get_interest_over_time(["scada"], "today 12-m", "IN", 0, "")
    assert stale_res.status == "ok"
    assert stale_res.cached is True
    assert stale_res.stale is True
    assert stale_res.retrieved_at == live.retrieved_at
    assert "cached/stale" in (stale_res.reason or "").lower()


def test_circuit_breaker_opens_on_429_and_recovers_after_cooldown(tmp_path):
    now = {"t": 500.0}
    cb = CircuitBreaker(failure_threshold=2, cooldown_seconds=120.0, clock_fn=lambda: now["t"])
    settings = Settings(
        min_request_interval_seconds=0.0,
        max_retries=0,
        backoff_base_seconds=0.001,
        cache_db_path=str(tmp_path / "cb_cache.db"),
    )
    calls = {"count": 0}
    state = {"raise_429": True}

    provider = PyTrendsNextProvider(
        settings=settings,
        throttler=RequestThrottler(0.0),
        circuit_breaker=cb,
        client_factory=lambda: FakeTrendReq(raise_429=state["raise_429"], counter=calls),
    )

    # First two 429s trigger circuit breaker
    r1 = provider.get_interest_over_time(["k1"], "today 12-m", "US", 0, "")
    r2 = provider.get_interest_over_time(["k2"], "today 12-m", "US", 0, "")
    assert r1.status == "unavailable"
    assert r2.status == "unavailable"
    assert cb.status()["state"] == "open"

    # During cooldown, upstream must NOT be called
    before_cooldown_calls = calls["count"]
    r3 = provider.get_interest_over_time(["k3"], "today 12-m", "US", 0, "")
    assert r3.status == "unavailable"
    assert "circuit breaker open" in (r3.reason or "").lower()
    assert calls["count"] == before_cooldown_calls

    # After cooldown expires and upstream recovers, circuit closes
    now["t"] = 625.0
    state["raise_429"] = False
    r4 = provider.get_interest_over_time(["k4"], "today 12-m", "US", 0, "")
    assert r4.status == "ok"
    assert cb.status()["state"] == "closed"


def test_fastapi_health_includes_metrics_and_capabilities():
    client = TestClient(app)
    health = client.get("/health")
    assert health.status_code == 200
    body = health.json()
    assert body["status"] == "ok"
    assert "circuit_breaker" in body
    assert "metrics" in body

    caps = client.get("/capabilities")
    assert caps.status_code == 200
    assert caps.json()["max_compare_keywords"] == 5
