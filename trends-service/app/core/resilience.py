import json
from pathlib import Path
import random
import re
import sqlite3
import threading
import time
from dataclasses import dataclass
from typing import Any, Callable, Dict, Optional, Set, Tuple, Type, TypeVar

T = TypeVar("T")


@dataclass
class CacheLookup:
    value: Any
    is_stale: bool


class TTLCache:
    """
    Thread-safe TTL cache with optional SQLite persistence that retains expired entries
    as stale fallbacks so TRENX can serve the last known good response across restarts
    when upstream Google Trends is unavailable.
    """

    def __init__(
        self,
        ttl_seconds: int = 86400,
        max_entries: int = 1024,
        clock_fn: Callable[[], float] = time.time,
        db_path: Optional[str] = None,
        deserializer: Optional[Callable[[Any], Any]] = None,
    ) -> None:
        self._ttl = ttl_seconds
        self._max_entries = max_entries
        self._clock = clock_fn
        self._db_path = db_path
        self._deserializer = deserializer
        # key -> (expires_at, stored_at, value)
        self._store: Dict[str, Tuple[float, float, Any]] = {}
        self._lock = threading.Lock()
        if self._db_path:
            self._init_db()

    def _init_db(self) -> None:
        assert self._db_path is not None
        Path(self._db_path).parent.mkdir(parents=True, exist_ok=True)
        with sqlite3.connect(self._db_path) as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS trends_cache (
                    cache_key TEXT PRIMARY KEY,
                    expires_at REAL NOT NULL,
                    stored_at REAL NOT NULL,
                    payload_json TEXT NOT NULL
                )
                """
            )
            conn.commit()

    def _serialize_value(self, value: Any) -> str:
        if hasattr(value, "model_dump"):
            return json.dumps(value.model_dump())
        return json.dumps(value)

    def _deserialize_value(self, raw_json: str) -> Any:
        parsed = json.loads(raw_json)
        if self._deserializer:
            return self._deserializer(parsed)
        return parsed

    def get(self, key: str) -> Optional[Any]:
        res = self.get_with_meta(key)
        if res is None or res.is_stale:
            return None
        return res.value

    def get_with_meta(self, key: str) -> Optional[CacheLookup]:
        now = self._clock()
        with self._lock:
            entry = self._store.get(key)
            if entry is not None:
                expires_at, _stored_at, value = entry
                return CacheLookup(value=value, is_stale=(now >= expires_at))

            if self._db_path:
                with sqlite3.connect(self._db_path) as conn:
                    row = conn.execute(
                        "SELECT expires_at, stored_at, payload_json FROM trends_cache WHERE cache_key = ?",
                        (key,),
                    ).fetchone()
                if row is not None:
                    expires_at, stored_at, payload_json = row
                    value = self._deserialize_value(payload_json)
                    self._store[key] = (expires_at, stored_at, value)
                    return CacheLookup(value=value, is_stale=(now >= expires_at))
            return None

    def set(self, key: str, value: Any) -> None:
        now = self._clock()
        expires_at = now + self._ttl
        with self._lock:
            if len(self._store) >= self._max_entries and key not in self._store:
                oldest_key = min(self._store.items(), key=lambda item: item[1][1])[0]
                del self._store[oldest_key]
            self._store[key] = (expires_at, now, value)
            if self._db_path:
                payload_json = self._serialize_value(value)
                with sqlite3.connect(self._db_path) as conn:
                    conn.execute(
                        """
                        INSERT INTO trends_cache (cache_key, expires_at, stored_at, payload_json)
                        VALUES (?, ?, ?, ?)
                        ON CONFLICT(cache_key) DO UPDATE SET
                            expires_at = excluded.expires_at,
                            stored_at = excluded.stored_at,
                            payload_json = excluded.payload_json
                        """,
                        (key, expires_at, now, payload_json),
                    )
                    conn.commit()

    def clear(self) -> None:
        with self._lock:
            self._store.clear()
            if self._db_path:
                with sqlite3.connect(self._db_path) as conn:
                    conn.execute("DELETE FROM trends_cache")
                    conn.commit()

    def size(self) -> int:
        with self._lock:
            if self._db_path:
                with sqlite3.connect(self._db_path) as conn:
                    row = conn.execute("SELECT COUNT(*) FROM trends_cache").fetchone()
                    return int(row[0]) if row else len(self._store)
            return len(self._store)


class RequestThrottler:
    """Enforces a minimum interval between upstream Google Trends requests."""

    def __init__(
        self,
        min_interval_seconds: float = 2.0,
        clock_fn: Callable[[], float] = time.monotonic,
        sleep_fn: Callable[[float], None] = time.sleep,
    ) -> None:
        self._min_interval = max(0.0, min_interval_seconds)
        self._clock = clock_fn
        self._sleep = sleep_fn
        self._last_call = 0.0
        self._lock = threading.Lock()

    def wait_turn(self) -> None:
        if self._min_interval <= 0:
            return
        with self._lock:
            now = self._clock()
            elapsed = now - self._last_call
            if self._last_call > 0 and elapsed < self._min_interval:
                self._sleep(self._min_interval - elapsed)
            self._last_call = self._clock()


class CircuitBreaker:
    """
    Three-state circuit breaker with a single HALF_OPEN recovery probe.
    """

    def __init__(
        self,
        failure_threshold: int = 3,
        cooldown_seconds: float = 300.0,
        clock_fn: Callable[[], float] = time.monotonic,
    ) -> None:
        self._threshold = max(1, failure_threshold)
        self._cooldown = max(1.0, cooldown_seconds)
        self._clock = clock_fn
        self._consecutive_429 = 0
        self._open_until: float = 0.0
        self._half_open_probe = False
        self._lock = threading.Lock()

    def allow_request(self) -> Tuple[bool, float]:
        with self._lock:
            now = self._clock()

            if self._open_until > now:
                return False, round(self._open_until - now, 2)

            if self._consecutive_429 >= self._threshold:
                if self._half_open_probe:
                    return False, 0.0

                self._half_open_probe = True
                return True, 0.0

            return True, 0.0

    def record_success(self) -> None:
        with self._lock:
            self._consecutive_429 = 0
            self._open_until = 0.0
            self._half_open_probe = False

    def record_429(self, retry_after_seconds: Optional[float] = None) -> None:
        with self._lock:
            now = self._clock()
            self._consecutive_429 += 1

            if self._consecutive_429 >= self._threshold:
                cooldown = max(self._cooldown, retry_after_seconds or 0.0)
                self._open_until = now + cooldown

            self._half_open_probe = False

    def record_failure(self) -> None:
        """Release a HALF_OPEN probe after a non-429 upstream failure."""
        with self._lock:
            if self._half_open_probe:
                self._open_until = self._clock() + self._cooldown
                self._half_open_probe = False

    def status(self) -> Dict[str, Any]:
        with self._lock:
            now = self._clock()
            is_open = self._open_until > now

            if is_open:
                state = "open"
            elif self._consecutive_429 >= self._threshold:
                state = "half_open"
            else:
                state = "closed"

            return {
                "state": state,
                "consecutive_429s": self._consecutive_429,
                "cooldown_remaining_seconds": round(
                    max(0.0, self._open_until - now), 2
                ),
            }

class TrendsMetrics:
    """Thread-safe telemetry counters for Google Trends request management."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.total_requests = 0
        self.cache_hits = 0
        self.stale_hits = 0
        self.cache_misses = 0
        self.coalesced_requests = 0
        self.upstream_calls = 0
        self.rate_limit_429_count = 0
        self.background_refreshes = 0

    def inc(self, field: str, amount: int = 1) -> None:
        with self._lock:
            setattr(self, field, getattr(self, field) + amount)

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            hit_rate = (
                round((self.cache_hits / self.total_requests) * 100, 2)
                if self.total_requests > 0
                else 0.0
            )
            return {
                "total_requests": self.total_requests,
                "cache_hits": self.cache_hits,
                "stale_hits": self.stale_hits,
                "cache_misses": self.cache_misses,
                "coalesced_requests": self.coalesced_requests,
                "upstream_calls": self.upstream_calls,
                "rate_limit_429_count": self.rate_limit_429_count,
                "background_refreshes": self.background_refreshes,
                "cache_hit_rate_percent": hit_rate,
            }


class TrendsRequestQueue:
    """
    Centralized single-concurrency queue with in-flight request coalescing and
    deduplicated asynchronous background refresh.
    """

    def __init__(self, throttler: RequestThrottler) -> None:
        self._throttler = throttler
        self._upstream_lock = threading.Lock()
        self._coord_lock = threading.Lock()
        self._inflight: Dict[str, Tuple[threading.Event, Dict[str, Any]]] = {}
        self._bg_jobs: Set[str] = set()

    def run_coalesced(
        self,
        key: str,
        fn: Callable[[], T],
        metrics: Optional[TrendsMetrics] = None,
    ) -> T:
        with self._coord_lock:
            existing = self._inflight.get(key)
            if existing is not None:
                event, box = existing
                if metrics:
                    metrics.inc("coalesced_requests")
                leader = False
            else:
                event = threading.Event()
                box = {}
                self._inflight[key] = (event, box)
                leader = True

        if not leader:
            event.wait()
            if "error" in box:
                raise box["error"]
            return box["result"]

        try:
            with self._upstream_lock:
                self._throttler.wait_turn()
                if metrics:
                    metrics.inc("upstream_calls")
                result = fn()
            box["result"] = result
            return result
        except BaseException as exc:
            box["error"] = exc
            raise
        finally:
            with self._coord_lock:
                self._inflight.pop(key, None)
            event.set()

    def schedule_background(
        self,
        key: str,
        fn: Callable[[], None],
        metrics: Optional[TrendsMetrics] = None,
    ) -> bool:
        with self._coord_lock:
            if key in self._bg_jobs:
                return False
            self._bg_jobs.add(key)

        if metrics:
            metrics.inc("background_refreshes")

        def _worker() -> None:
            try:
                fn()
            except Exception:
                pass
            finally:
                with self._coord_lock:
                    self._bg_jobs.discard(key)

        thread = threading.Thread(target=_worker, daemon=True)
        thread.start()
        return True


def parse_retry_after_seconds(exc: BaseException) -> Optional[float]:
    """Extract Retry-After seconds from an exception or its response headers if present."""
    resp = getattr(exc, "response", None)
    if resp is not None:
        headers = getattr(resp, "headers", None)
        if headers and "Retry-After" in headers:
            try:
                return max(0.0, float(headers["Retry-After"]))
            except (TypeError, ValueError):
                pass
    match = re.search(r"retry[-_ ]after[:= ]+(\d+(?:\.\d+)?)", str(exc), re.IGNORECASE)
    if match:
        return max(0.0, float(match.group(1)))
    return None


def execute_with_backoff(
    fn: Callable[[], T],
    *,
    max_retries: int = 2,
    backoff_base_seconds: float = 2.0,
    retryable_exceptions: Tuple[Type[BaseException], ...] = (Exception,),
    sleep_fn: Callable[[float], None] = time.sleep,
    on_retry: Optional[Callable[[BaseException], None]] = None,
) -> T:
    """Execute fn with exponential backoff, jitter, and Retry-After respect."""
    attempt = 0
    while True:
        try:
            return fn()
        except retryable_exceptions as exc:
            if on_retry:
                on_retry(exc)
            attempt += 1
            if attempt > max_retries:
                raise exc
            retry_after = parse_retry_after_seconds(exc)
            jitter = random.uniform(0.1, 0.6)
            delay = (
                retry_after + jitter
                if retry_after is not None
                else (backoff_base_seconds * (2 ** (attempt - 1))) + jitter
            )
            sleep_fn(delay)
