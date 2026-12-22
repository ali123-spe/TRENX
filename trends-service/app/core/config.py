import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    provider: str = os.getenv("TRENDS_PROVIDER", "pytrends_next")
    api_key: str = os.getenv("TRENDS_API_KEY", "")
    cache_ttl_seconds: int = int(os.getenv("TRENDS_CACHE_TTL_SECONDS", "1800"))
    min_request_interval_seconds: float = float(
        os.getenv("TRENDS_MIN_REQUEST_INTERVAL_SECONDS", "1.5")
    )
    max_retries: int = int(os.getenv("TRENDS_MAX_RETRIES", "3"))
    backoff_base_seconds: float = float(os.getenv("TRENDS_BACKOFF_BASE_SECONDS", "2.0"))
    timeout_seconds: float = float(os.getenv("TRENDS_TIMEOUT_SECONDS", "15.0"))


def get_settings() -> Settings:
    return Settings()
