from abc import ABC, abstractmethod
from typing import List

from ..models.schemas import (
    CapabilitiesResponse,
    RegionInterestPoint,
    RelatedQueriesBundle,
    RelatedTopicsBundle,
    SuggestionItem,
    TrendsPayload,
    TrendTimePoint,
)


class TrendsProvider(ABC):
    """Provider-independent interface for Google Trends data sources."""

    provider_name: str

    @abstractmethod
    def get_capabilities(self) -> CapabilitiesResponse:
        ...

    @abstractmethod
    def get_interest_over_time(
        self,
        keywords: List[str],
        timeframe: str,
        geo: str,
        cat: int,
        gprop: str,
    ) -> TrendsPayload[List[TrendTimePoint]]:
        ...

    @abstractmethod
    def get_interest_by_region(
        self,
        keywords: List[str],
        timeframe: str,
        geo: str,
        cat: int,
        gprop: str,
        resolution: str,
    ) -> TrendsPayload[List[RegionInterestPoint]]:
        ...

    @abstractmethod
    def get_related_queries(
        self,
        keyword: str,
        timeframe: str,
        geo: str,
        cat: int,
        gprop: str,
    ) -> TrendsPayload[RelatedQueriesBundle]:
        ...

    @abstractmethod
    def get_related_topics(
        self,
        keyword: str,
        timeframe: str,
        geo: str,
        cat: int,
        gprop: str,
    ) -> TrendsPayload[RelatedTopicsBundle]:
        ...

    @abstractmethod
    def get_suggestions(self, keyword: str) -> TrendsPayload[List[SuggestionItem]]:
        ...
