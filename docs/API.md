# TRENX API Documentation

Base URL: `http://localhost:4000/api`  
Authentication: Supabase JWT via `Authorization: Bearer <token>` (required for mutating/persistent workspace routes).

---

## Health & Diagnostics

### `GET /api/health`
Returns backend status, Supabase configuration status, AI provider status, and Python `trends-service` health.

---

## Projects & Dashboard

### `GET /api/projects/dashboard?projectId=<uuid>`
Returns dashboard summary (`total_projects`, `total_keywords`, `trending_keywords`, `recent_content`, `recent_activity`, `saved_collections`).

### `GET /api/projects`
Lists research projects owned by the authenticated user.

### `POST /api/projects` (Auth required)
Body: `{ "name": string, "description"?: string, "target_country"?: string, "language"?: string, "industry"?: string }`

### `DELETE /api/projects/:id` (Auth required)
Deletes a research project owned by the user.

---

## AI Keyword Discovery & SEO Insights

### `POST /api/discover`
Body:
```json
{
  "sourceType": "article" | "topic" | "seed_keyword" | "url",
  "content": "string",
  "country": "US",
  "language": "en",
  "industry": "Technology",
  "projectId": "optional-uuid"
}
```
Extracts text safely (if `sourceType === "url"`, with SSRF protection) and returns AI-classified keywords across `primary`, `secondary`, `long_tail`, `related`, and `question` categories.

### `POST /api/insights`
Body:
```json
{
  "content": "string",
  "targetKeyword": "optional-string",
  "country": "US",
  "language": "en",
  "industry": "optional-string",
  "projectId": "optional-uuid"
}
```
Returns `source_origin: "ai_generated"` SEO recommendations: focus keyword, secondary keywords, search intent, content gaps, titles, meta descriptions, headings, and FAQs.

---

## Google Trends (Proxied to Python `trends-service`)

### `GET /api/trends/capabilities`
Returns supported timeframes, search types (`""`, `images`, `news`, `youtube`, `froogle`), and region resolutions.

### `GET /api/trends/suggestions?keyword=<term>`
Returns Google Trends topic suggestions.

### `POST /api/trends/keyword-bundle`
Body: `{ "keyword": string, "timeframe": "now 1-d" | "now 7-d" | "today 1-m" | "today 3-m" | "today 6-m" | "today 12-m", "geo": string, "cat": number, "gprop": string }`  
Returns `interest_over_time`, `interest_by_region`, `related_queries`, and `related_topics`, each wrapped with `status` (`ok` | `unavailable`), `metric_type: "relative_interest_0_100"`, and `retrieved_at`.

### `POST /api/trends/compare`
Body: `{ "keywords": string[] (1..5), "timeframe": ..., "geo": string, "cat": number, "gprop": string }`

---

## Workspace & Reporting

### `GET /api/workspace/keywords?projectId=<uuid>&savedOnly=true|false`
### `POST /api/workspace/keywords/save` (Auth required)
### `GET /api/workspace/collections`
### `POST /api/workspace/collections` (Auth required)
### `GET /api/workspace/content?projectId=<uuid>`
### `GET /api/workspace/activity`
### `GET /api/workspace/export/csv?projectId=<uuid>` (Auth required)
Returns formula-injection-sanitized CSV report (`text/csv`).
