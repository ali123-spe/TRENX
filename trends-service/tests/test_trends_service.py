import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from pytrends_next import TooManyRequestsError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import Settings
from app.core.resilience import RequestThrottler, TTLCache, execute_with_backoff
from app.main import app
from app.providers.pytrends_next_provider import PyTrendsNextProvider


class FakeTrendReq:
    def __init__(self, raise_429: bool = False):
        self.raise_429 = raise_429
        self.kw_list = []

    def build_payload(self, kw_list, cat=0, timeframe="today 12-m", geo="", gprop=""):
        self.kw_list = kw_list

    def interest_over_time(self):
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


def test_ttl_cache_roundtrip():
    cache = TTLCache(ttl_seconds=60)
    cache.set("k1", {"ok": True})
    assert cache.get("k1") == {"ok": True}
    assert cache.get("missing") is None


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


def test_provider_clamps_and_caches_interest():
    settings = Settings(min_request_interval_seconds=0.0, max_retries=1, backoff_base_seconds=0.01)
    provider = PyTrendsNextProvider(
        settings=settings,
        throttler=RequestThrottler(0.0),
        client_factory=lambda: FakeTrendReq(raise_429=False),
    )
    first = provider.get_interest_over_time(["ai seo"], "today 12-m", "US", 0, "")
    assert first.status == "ok"
    assert first.metric_type == "relative_interest_0_100"
    assert first.cached is False
    assert first.data is not None
    assert first.data[0].values["ai seo"] == 42
    assert first.data[1].values["ai seo"] == 100  # clamped from 150

    second = provider.get_interest_over_time(["ai seo"], "today 12-m", "US", 0, "")
    assert second.cached is True


def test_provider_returns_unavailable_on_429_never_fake_data():
    settings = Settings(min_request_interval_seconds=0.0, max_retries=1, backoff_base_seconds=0.001)
    provider = PyTrendsNextProvider(
        settings=settings,
        throttler=RequestThrottler(0.0),
        client_factory=lambda: FakeTrendReq(raise_429=True),
    )
    res = provider.get_interest_over_time(["ai seo"], "today 12-m", "US", 0, "")
    assert res.status == "unavailable"
    assert res.data is None
    assert "429" in (res.reason or "")


def test_fastapi_health_and_capabilities():
    client = TestClient(app)
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    caps = client.get("/capabilities")
    assert caps.status_code == 200
    assert caps.json()["max_compare_keywords"] == 5
