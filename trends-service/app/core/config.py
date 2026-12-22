import os
from dataclasses import dataclass


from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class Settings:
    provider: str = os.getenv("TRENDS_PROVIDER", "pytrends_next")
    api_key: str = os.getenv("TRENDS_API_KEY", "")
    # 24-hour default cache TTL
    cache_ttl_seconds: int = int(os.getenv("TRENDS_CACHE_TTL_SECONDS", "86400"))
    cache_db_path: str = os.getenv(
        "TRENDS_CACHE_DB_PATH", str(BASE_DIR / ".cache" / "trends_cache.db")
    )
    min_request_interval_seconds: float = float(
        os.getenv("TRENDS_MIN_REQUEST_INTERVAL_SECONDS", "2.0")
    )
    max_retries: int = int(os.getenv("TRENDS_MAX_RETRIES", "2"))
    backoff_base_seconds: float = float(os.getenv("TRENDS_BACKOFF_BASE_SECONDS", "2.0"))
    timeout_seconds: float = float(os.getenv("TRENDS_TIMEOUT_SECONDS", "15.0"))
    circuit_breaker_threshold: int = int(os.getenv("TRENDS_CB_THRESHOLD", "3"))
    circuit_breaker_cooldown_seconds: float = float(
        os.getenv("TRENDS_CB_COOLDOWN_SECONDS", "300.0")
    )


def get_settings() -> Settings:
    return Settings()
