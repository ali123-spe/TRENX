# TRENX MCP Integrations

## 1. Active Built-In Integrations

### A. `trenx-trends` (Google Trends)
Wraps `trendsClient` (proxied to the Python `pytrends-next` microservice):
- `trends_interest_over_time` — Relative search interest (0–100) over time.
- `trends_interest_by_region` — Regional relative interest breakdown.
- `trends_related_queries` — Top and rising related queries.
- `trends_related_topics` — Top and rising related topics.
- `trends_compare_keywords` — Multi-keyword comparison (2–5 keywords).

### B. `trenx-keywords` (Keyword Intelligence)
Wraps `trendsClient.getSuggestions` and `createAIProvider().discoverKeywords`:
- `keywords_suggestions` — Google Trends topic autocomplete suggestions.
- `keywords_discover` — Categorized SEO keyword discovery from article, topic, seed keyword, or URL.

### C. `trenx-website` (Website Intelligence)
Wraps `extractTextFromUrl` (with SSRF protection) and `createAIProvider().generateSeoInsights`:
- `website_extract_content` — Safe HTML title & body text extraction.
- `website_analyze_seo` — Safe URL extraction + structured SEO recommendations.

---

## 2. Unconfigured Architecture Placeholders

### D. `google-search-console`
- **Status:** `unconfigured`
- **Requirement:** Google Search Console OAuth 2.0 client credentials and user authorization flow.
- **Behavior:** Connection attempts return HTTP 503 with an explicit unconfigured reason. Never fabricates clicks, impressions, or query data.

### E. `google-analytics`
- **Status:** `unconfigured`
- **Requirement:** Google Analytics Data API (GA4) credentials and property permissions.
- **Behavior:** Connection attempts return HTTP 503 with an explicit unconfigured reason. Never fabricates traffic or conversion metrics.
