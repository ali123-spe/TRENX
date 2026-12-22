import random
import threading
import time
from typing import Any, Callable, Optional, Tuple, Type, TypeVar

T = TypeVar("T")


class TTLCache:
    """Thread-safe in-memory TTL cache for Trends responses."""

    def __init__(self, ttl_seconds: int = 1800, max_entries: int = 512) -> None:
        self._ttl = ttl_seconds
        self._max_entries = max_entries
        self._store: dict[str, Tuple[float, Any]] = {}
        self._lock = threading.Lock()

    def get(self, key: str) -> Optional[Any]:
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return None
            expires_at, value = entry
            if now >= expires_at:
                del self._store[key]
                return None
            return value

    def set(self, key: str, value: Any) -> None:
        now = time.monotonic()
        with self._lock:
            if len(self._store) >= self._max_entries:
                # Evict expired entries first, then oldest
                expired = [k for k, (exp, _) in self._store.items() if now >= exp]
                for k in expired:
                    del self._store[k]
                if len(self._store) >= self._max_entries:
                    oldest_key = min(self._store.items(), key=lambda item: item[1][0])[0]
                    del self._store[oldest_key]
            self._store[key] = (now + self._ttl, value)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


class RequestThrottler:
    """Enforces a minimum interval between upstream Google Trends requests."""

    def __init__(self, min_interval_seconds: float = 1.5) -> None:
        self._min_interval = max(0.0, min_interval_seconds)
        self._last_call = 0.0
        self._lock = threading.Lock()

    def wait_turn(self) -> None:
        if self._min_interval <= 0:
            return
        with self._lock:
            now = time.monotonic()
            elapsed = now - self._last_call
            if elapsed < self._min_interval:
                time.sleep(self._min_interval - elapsed)
            self._last_call = time.monotonic()


def execute_with_backoff(
    fn: Callable[[], T],
    *,
    max_retries: int = 3,
    backoff_base_seconds: float = 2.0,
    retryable_exceptions: Tuple[Type[BaseException], ...] = (Exception,),
    sleep_fn: Callable[[float], None] = time.sleep,
) -> T:
    """Execute fn with exponential backoff and jitter on transient failures / HTTP 429."""
    attempt = 0
    while True:
        try:
            return fn()
        except retryable_exceptions as exc:
            attempt += 1
            if attempt > max_retries:
                raise exc
            jitter = random.uniform(0.1, 0.6)
            delay = (backoff_base_seconds * (2 ** (attempt - 1))) + jitter
            sleep_fn(delay)
