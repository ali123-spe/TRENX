from datetime import datetime, timezone
from typing import Any, Dict, Generic, List, Literal, Optional, TypeVar
from pydantic import BaseModel, Field

T = TypeVar("T")


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class TrendsPayload(BaseModel, Generic[T]):
    status: Literal["ok", "partial", "unavailable"]
    data_state: Literal["LIVE", "CACHED", "UNAVAILABLE"] = "LIVE"
    provider: str
    metric_type: Literal["relative_interest_0_100"] = "relative_interest_0_100"
    retrieved_at: str = Field(default_factory=utc_now_iso)
    cached: bool = False
    stale: bool = False
    reason: Optional[str] = None
    data: Optional[T] = None


class TrendTimePoint(BaseModel):
    date: str
    values: Dict[str, int]
    is_partial: bool = False


class RegionInterestPoint(BaseModel):
    region: str
    geo_code: Optional[str] = None
    values: Dict[str, int]


class RelatedQueryItem(BaseModel):
    query: str
    value: Any


class RelatedTopicItem(BaseModel):
    topic_title: str
    topic_type: str
    value: Any


class RelatedQueriesBundle(BaseModel):
    top: List[RelatedQueryItem] = Field(default_factory=list)
    rising: List[RelatedQueryItem] = Field(default_factory=list)


class RelatedTopicsBundle(BaseModel):
    top: List[RelatedTopicItem] = Field(default_factory=list)
    rising: List[RelatedTopicItem] = Field(default_factory=list)


class SuggestionItem(BaseModel):
    mid: str
    title: str
    type: str


class FilterOption(BaseModel):
    value: str
    label: str
    supported: bool = True


class CapabilitiesResponse(BaseModel):
    provider: str
    timeframes: List[FilterOption]
    search_types: List[FilterOption]
    resolutions: List[FilterOption]
    max_compare_keywords: int = 5
    notes: str


class KeywordsQueryRequest(BaseModel):
    keywords: List[str] = Field(min_length=1, max_length=5)
    timeframe: str = "today 12-m"
    geo: str = ""
    cat: int = 0
    gprop: str = ""
    resolution: str = "REGION"


class SingleKeywordRequest(BaseModel):
    keyword: str = Field(min_length=1, max_length=120)
    timeframe: str = "today 12-m"
    geo: str = ""
    cat: int = 0
    gprop: str = ""
