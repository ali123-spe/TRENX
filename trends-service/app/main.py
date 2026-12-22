from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from .core.config import Settings, get_settings
from .models.schemas import KeywordsQueryRequest, SingleKeywordRequest, TrendsPayload, utc_now_iso
from .providers.base import TrendsProvider
from .providers.official_google_provider import OfficialGoogleTrendsProvider
from .providers.pytrends_next_provider import PyTrendsNextProvider

app = FastAPI(
    title="TRENX Trends Microservice",
    version="1.0.0",
    description="Provider-independent Google Trends data service for TRENX by INGSOL.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:4000", "http://localhost:5173"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

_provider_instance: TrendsProvider | None = None


def get_provider(settings: Settings = Depends(get_settings)) -> TrendsProvider:
    global _provider_instance
    if _provider_instance is None:
        if settings.provider == "official":
            _provider_instance = OfficialGoogleTrendsProvider()
        else:
            _provider_instance = PyTrendsNextProvider(settings=settings)
    return _provider_instance


def verify_internal_key(
    x_trends_api_key: str = Header(default=""),
    settings: Settings = Depends(get_settings),
) -> None:
    if settings.api_key and x_trends_api_key != settings.api_key:
        raise HTTPException(status_code=401, detail="Invalid trends service API key")


@app.get("/health")
def health(provider: TrendsProvider = Depends(get_provider)) -> dict:
    diag = (
        provider.get_diagnostics()
        if hasattr(provider, "get_diagnostics")
        else {"provider": provider.provider_name}
    )
    return {"status": "ok", **diag}


@app.get("/metrics", dependencies=[Depends(verify_internal_key)])
def metrics(provider: TrendsProvider = Depends(get_provider)) -> dict:
    if hasattr(provider, "get_diagnostics"):
        return provider.get_diagnostics()
    return {"provider": provider.provider_name}


@app.get("/capabilities")
def capabilities(provider: TrendsProvider = Depends(get_provider)):
    return provider.get_capabilities()


@app.post("/interest-over-time", dependencies=[Depends(verify_internal_key)])
def interest_over_time(
    body: KeywordsQueryRequest,
    provider: TrendsProvider = Depends(get_provider),
):
    return provider.get_interest_over_time(
        keywords=body.keywords,
        timeframe=body.timeframe,
        geo=body.geo,
        cat=body.cat,
        gprop=body.gprop,
    )


@app.post("/interest-by-region", dependencies=[Depends(verify_internal_key)])
def interest_by_region(
    body: KeywordsQueryRequest,
    provider: TrendsProvider = Depends(get_provider),
):
    return provider.get_interest_by_region(
        keywords=body.keywords,
        timeframe=body.timeframe,
        geo=body.geo,
        cat=body.cat,
        gprop=body.gprop,
        resolution=body.resolution,
    )


@app.post("/related-queries", dependencies=[Depends(verify_internal_key)])
def related_queries(
    body: SingleKeywordRequest,
    provider: TrendsProvider = Depends(get_provider),
):
    return provider.get_related_queries(
        keyword=body.keyword,
        timeframe=body.timeframe,
        geo=body.geo,
        cat=body.cat,
        gprop=body.gprop,
    )


@app.post("/related-topics", dependencies=[Depends(verify_internal_key)])
def related_topics(
    body: SingleKeywordRequest,
    provider: TrendsProvider = Depends(get_provider),
):
    return provider.get_related_topics(
        keyword=body.keyword,
        timeframe=body.timeframe,
        geo=body.geo,
        cat=body.cat,
        gprop=body.gprop,
    )


@app.get("/suggestions", dependencies=[Depends(verify_internal_key)])
def suggestions(
    keyword: str = Query(min_length=1, max_length=120),
    provider: TrendsProvider = Depends(get_provider),
):
    return provider.get_suggestions(keyword=keyword)


@app.post("/keyword-bundle", dependencies=[Depends(verify_internal_key)])
def keyword_bundle(
    body: SingleKeywordRequest,
    provider: TrendsProvider = Depends(get_provider),
):
    iot = provider.get_interest_over_time(
        [body.keyword], body.timeframe, body.geo, body.cat, body.gprop
    )
    if iot.status == "unavailable" and iot.reason and "429" in iot.reason:
        rate_limited = TrendsPayload(
            status="unavailable",
            provider=provider.provider_name,
            retrieved_at=utc_now_iso(),
            cached=False,
            reason=iot.reason,
            data=None,
        )
        return {
            "keyword": body.keyword,
            "timeframe": body.timeframe,
            "geo": body.geo,
            "cat": body.cat,
            "gprop": body.gprop,
            "interest_over_time": iot,
            "interest_by_region": rate_limited,
            "related_queries": rate_limited,
            "related_topics": rate_limited,
        }

    return {
        "keyword": body.keyword,
        "timeframe": body.timeframe,
        "geo": body.geo,
        "cat": body.cat,
        "gprop": body.gprop,
        "interest_over_time": iot,
        "interest_by_region": provider.get_interest_by_region(
            [body.keyword],
            body.timeframe,
            body.geo,
            body.cat,
            body.gprop,
            "COUNTRY" if not body.geo else "REGION",
        ),
        "related_queries": provider.get_related_queries(
            body.keyword, body.timeframe, body.geo, body.cat, body.gprop
        ),
        "related_topics": provider.get_related_topics(
            body.keyword, body.timeframe, body.geo, body.cat, body.gprop
        ),
    }


@app.post("/compare", dependencies=[Depends(verify_internal_key)])
def compare_keywords(
    body: KeywordsQueryRequest,
    provider: TrendsProvider = Depends(get_provider),
):
    iot = provider.get_interest_over_time(
        body.keywords, body.timeframe, body.geo, body.cat, body.gprop
    )
    if iot.status == "unavailable" and iot.reason and "429" in iot.reason:
        ibr = TrendsPayload(
            status="unavailable",
            provider=provider.provider_name,
            retrieved_at=utc_now_iso(),
            cached=False,
            reason=iot.reason,
            data=None,
        )
    else:
        ibr = provider.get_interest_by_region(
            body.keywords,
            body.timeframe,
            body.geo,
            body.cat,
            body.gprop,
            "COUNTRY" if not body.geo else "REGION",
        )
    return {
        "keywords": body.keywords,
        "timeframe": body.timeframe,
        "geo": body.geo,
        "cat": body.cat,
        "gprop": body.gprop,
        "interest_over_time": iot,
        "interest_by_region": ibr,
    }
