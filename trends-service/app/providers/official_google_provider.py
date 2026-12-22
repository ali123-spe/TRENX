from typing import List

from ..models.schemas import (
    CapabilitiesResponse,
    FilterOption,
    RegionInterestPoint,
    RelatedQueriesBundle,
    RelatedTopicsBundle,
    SuggestionItem,
    TrendsPayload,
    TrendTimePoint,
    utc_now_iso,
)
from .base import TrendsProvider


class OfficialGoogleTrendsProvider(TrendsProvider):
    """
    Drop-in adapter placeholder for Google's Official Trends API (alpha).
    Activate by setting TRENDS_PROVIDER=official once API credentials are approved.
    """

    provider_name = "google-trends-official-alpha"

    def get_capabilities(self) -> CapabilitiesResponse:
        return CapabilitiesResponse(
            provider=self.provider_name,
            timeframes=[FilterOption(value="today 12-m", label="Past 12 Months", supported=False)],
            search_types=[FilterOption(value="", label="Web Search", supported=False)],
            resolutions=[FilterOption(value="COUNTRY", label="Country", supported=False)],
            max_compare_keywords=5,
            notes="Official Google Trends API alpha credentials not yet configured.",
        )

    def _not_configured(self) -> TrendsPayload:
        return TrendsPayload(
            status="unavailable",
            provider=self.provider_name,
            retrieved_at=utc_now_iso(),
            cached=False,
            reason="Official Google Trends API alpha access is not configured yet.",
            data=None,
        )

    def get_interest_over_time(
        self, keywords: List[str], timeframe: str, geo: str, cat: int, gprop: str
    ) -> TrendsPayload[List[TrendTimePoint]]:
        return self._not_configured()

    def get_interest_by_region(
        self,
        keywords: List[str],
        timeframe: str,
        geo: str,
        cat: int,
        gprop: str,
        resolution: str,
    ) -> TrendsPayload[List[RegionInterestPoint]]:
        return self._not_configured()

    def get_related_queries(
        self, keyword: str, timeframe: str, geo: str, cat: int, gprop: str
    ) -> TrendsPayload[RelatedQueriesBundle]:
        return self._not_configured()

    def get_related_topics(
        self, keyword: str, timeframe: str, geo: str, cat: int, gprop: str
    ) -> TrendsPayload[RelatedTopicsBundle]:
        return self._not_configured()

    def get_suggestions(self, keyword: str) -> TrendsPayload[List[SuggestionItem]]:
        return self._not_configured()
