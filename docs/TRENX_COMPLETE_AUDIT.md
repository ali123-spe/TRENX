# TRENX — Complete Technical Audit Report

**Product:** TRENX (*See What's Trending. Know What's Next.*) by INGSOL  
**Audit Date:** 2026-12-22  
**Scope:** Read-only technical audit of `frontend/`, `backend/`, `trends-service/`, `supabase/`, `START-TRENX.bat`, `STOP-TRENX.bat`, and `logs/`.  

---

## Classification Legend
- **A. Implemented and live-tested:** Executed against live running services/APIs and verified.
- **B. Implemented but not live-tested:** Code is complete and compiles (and/or passes mocked unit tests), but has not been executed against live upstream services/credentials.
- **C. Partially implemented:** Core structure or placeholder exists, but requires additional configuration/OAuth/features to operate.
- **D. Not implemented:** Missing from the codebase.

---

## 1. Application & Frontend Pages Inventory

All 9 pages in `frontend/src/pages/` are wired to real backend API endpoints via `apiRequest()` (`frontend/src/lib/api.ts`). **Zero pages use hardcoded demo/mock data.**

| Page | Route(s) | Backend Integration | Classification | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `DashboardPage.tsx` | `/` | `GET /api/projects/dashboard` | **B** | Renders real DB counts/lists or empty states; returns zeros when unauthenticated/Supabase unconfigured. |
| `DiscoverPage.tsx` | `/discover` | `POST /api/discover`, `POST /api/trends/keyword-bundle`, `POST /api/workspace/keywords/save` | **B** | All 4 modes (Paste Content, Website URL, Seed Keyword, Topic) + `KeywordResearchTable` implemented; blocked live by OpenAI HTTP 429 quota/rate limit. |
| `TrendsPage.tsx` | `/trends`, `/trends/:keyword` | `GET /api/trends/capabilities`, `POST /api/trends/keyword-bundle`, `POST /api/insights` | **B** | Displays 9-section keyword dashboard + `Measured` vs `AI-Generated` badges; not yet live-tested with real Google Trends traffic. |
| `ExplorePage.tsx` | `/explore` | `GET /api/trends/suggestions`, `POST /api/trends/keyword-bundle`, `GET /api/workspace/keywords` | **B** | Wired to Trends + Workspace APIs; not yet live-tested against upstream Google Trends. |
| `ComparePage.tsx` | `/compare` | `POST /api/trends/compare` | **B** | Supports 2–5 keywords and `?q=` URL prefill; not yet live-tested against upstream Google Trends. |
| `InsightsPage.tsx` | `/insights` | `POST /api/insights` | **B** | AI SEO recommendations; blocked live by OpenAI HTTP 429 quota/rate limit. |
| `WorkspacePage.tsx` | `/workspace` | `/api/projects`, `/api/workspace/*` | **B** | Project/collection CRUD and CSV export require live Supabase Auth + DB. |
| `IntegrationsPage.tsx` | `/integrations` | `/api/mcp/status`, `/api/mcp/tools`, `/api/mcp/servers/:id/*`, `/api/mcp/tools/:name/execute` | **A / B** | `GET /api/mcp/status` & `GET /api/mcp/tools` live-tested (**A**); authenticated UI tool execution pending live Supabase Auth (**B**). |
| `SettingsPage.tsx` | `/settings` | `GET /api/health`, Supabase Auth SDK | **A / B** | `/api/health` live-tested (**A**); Supabase Sign Up / Sign In pending Supabase env config (**B**). |

---

## 2. Backend API Route Inventory (`backend/src/routes/`)

Express server (`backend/src/index.ts`) uses `helmet()`, `cors()`, `express.json({ limit: '1mb' })`, `express-rate-limit`, `attachOptionalAuth`, and centralized Zod-aware `errorHandler`.

| Method & Path | Auth / RBAC | Validation | Classification | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `GET /api/health` | Public | None | **A** | Live-tested; reports backend, Supabase config, AI provider, and `trends-service` status. |
| `GET /api/auth/me` | `requireAuth` | Bearer JWT | **B** | Unit-tested middleware; live test blocked by missing Supabase config. |
| `GET /api/projects/dashboard` | `attachOptionalAuth` | Query `projectId` | **B** | Returns empty summary when unauthenticated. |
| `GET /api/projects` | `attachOptionalAuth` | None | **B** | Returns `[]` when unauthenticated. |
| `POST /api/projects` | `requireAuth` | `createProjectSchema` | **B** | Pending live Supabase. |
| `DELETE /api/projects/:id` | `requireAuth` | UUID param | **B** | Pending live Supabase. |
| `POST /api/discover` | `attachOptionalAuth` | `discoverSchema` | **B** | Pending live AI provider (OpenAI 429) & optional Supabase persistence. |
| `POST /api/insights` | `attachOptionalAuth` | `insightsSchema` | **B** | Pending live AI provider (OpenAI 429). |
| `GET /api/trends/capabilities` | Public | None | **B** | Proxies to Python `trends-service`. |
| `GET /api/trends/suggestions` | Public | Zod query `keyword` | **B** | Proxies to Python `trends-service`. |
| `POST /api/trends/keyword-bundle` | `attachOptionalAuth` | `singleBundleSchema` | **B** | Proxies to Python `trends-service`; persists snapshot if authenticated. |
| `POST /api/trends/compare` | `attachOptionalAuth` | `compareSchema` (1–5 kws) | **B** | Proxies to Python `trends-service`. |
| `GET /api/workspace/keywords` | `attachOptionalAuth` | Query filters | **B** | Pending live Supabase. |
| `POST /api/workspace/keywords/save` | `requireAuth` | `saveKeywordSchema` | **B** | Pending live Supabase. |
| `GET /api/workspace/collections` | `attachOptionalAuth` | None | **B** | Pending live Supabase. |
| `POST /api/workspace/collections` | `requireAuth` | `createCollectionSchema` | **B** | Pending live Supabase. |
| `GET /api/workspace/content` | `attachOptionalAuth` | Query `projectId` | **B** | Pending live Supabase. |
| `GET /api/workspace/activity` | `attachOptionalAuth` | None | **B** | Pending live Supabase. |
| `GET /api/workspace/export/csv` | `requireAuth` | Query `projectId` | **B** | CSV formula-injection sanitizer unit-tested (`core.test.ts`). |
| `GET /api/mcp/servers` | Public (sanitized) | None | **A** | Live-tested (`5` servers returned, zero secrets). |
| `GET /api/mcp/tools` | Public | `ServerIdSchema` | **A** | Live-tested (`9` tools returned). |
| `GET /api/mcp/status` | Public (sanitized) | None | **A** | Live-tested (`3` connected, `2` unconfigured, `0` errors). |
| `POST /api/mcp/servers/:id/connect` | `requireAuth` + `requireRole('owner','admin')` | `ServerIdSchema` | **B** | Unit-tested in `mcp.test.ts` and `auth.test.ts`; live HTTP pending Supabase. |
| `POST /api/mcp/servers/:id/disconnect` | `requireAuth` + `requireRole('owner','admin')` | `ServerIdSchema` | **B** | Unit-tested in `mcp.test.ts` and `auth.test.ts`; live HTTP pending Supabase. |
| `POST /api/mcp/tools/:name/execute` | `requireAuth` + `requireRole('owner','admin','member')` | `ToolNameSchema`, `ExecuteToolBodySchema` | **B** | Unauthenticated rejection live-tested (HTTP `503`); authorized live HTTP pending Supabase. |

---

## 3. AI Engine Audit (`backend/src/services/ai/`)

- **Supported Providers:** `openai` (OpenAI-compatible `chat/completions`), `gemini` (`generativelanguage.googleapis.com`), `anthropic` (`api.anthropic.com/v1/messages`).
- **Configuration:** Loaded from `backend/.env` via `import.meta.url` resolution in `backend/src/config/env.ts` (`AI_PROVIDER=openai`, `AI_MODEL=gpt-4o-mini`, `AI_API_KEY` length `164` verified without exposing value).
- **Features Requiring AI:** `POST /api/discover`, `POST /api/insights`, and MCP tools `keywords_discover` and `website_analyze_seo`.
- **Unresolved Issue:** The configured OpenAI API key is currently returning **HTTP 429 (rate limit/quota exceeded)** in live usage (out of scope for previous phase; requires billing/quota resolution or fallback provider configuration).

---

## 4. Google Trends Audit (`trends-service/`)

- **Endpoints (`trends-service/app/main.py`):** `/health`, `/capabilities`, `/interest-over-time`, `/interest-by-region`, `/related-queries`, `/related-topics`, `/suggestions`, `/keyword-bundle`, `/compare`.
- **Supported Timeframes:** `now 1-d`, `now 7-d`, `today 1-m`, `today 3-m`, `today 6-m` (translated to explicit `YYYY-MM-DD YYYY-MM-DD` range), `today 12-m`.
- **Supported Search Types:** `""` (Web), `images`, `news`, `youtube`, `froogle` (Shopping).
- **Data Integrity:** Returns `metric_type: "relative_interest_0_100"`, `retrieved_at`, and explicit `status: "unavailable"` on HTTP 429/errors; never fabricates data.
- **Testing Status:** `/health` and `/capabilities` tested via FastAPI `TestClient` and live `START-TRENX.bat` health check (**A**); `PyTrendsNextProvider` operations tested with `FakeTrendReq` in `pytest` (**B** for live upstream Google Trends).

---

## 5. MCP Infrastructure Inventory (`backend/src/services/mcp/`)

- **SDK:** `@modelcontextprotocol/sdk` `v1.32.3`.

| Server ID | Transport | Status | Tools | Classification |
| :--- | :--- | :--- | :--- | :--- |
| `trenx-trends` | `inmemory` | `connected` | `trends_interest_over_time`, `trends_interest_by_region`, `trends_related_queries`, `trends_related_topics`, `trends_compare_keywords` | **B** (registered/connected/executed in unit test; live Python `pytrends-next` call not yet run) |
| `trenx-keywords` | `inmemory` | `connected` | `keywords_suggestions`, `keywords_discover` | **B** (`keywords_discover` depends on AI provider) |
| `trenx-website` | `inmemory` | `connected` | `website_extract_content`, `website_analyze_seo` | **B** (`website_analyze_seo` depends on AI provider) |
| `google-search-console` | `http` | `unconfigured` | None (`0`) | **C** (architecture placeholder; requires OAuth 2.0) |
| `google-analytics` | `http` | `unconfigured` | None (`0`) | **C** (architecture placeholder; requires GA4 credentials & permissions) |

---

## 6. Database & Supabase Audit (`supabase/migrations/0001_initial_schema.sql`)

- **Tables (12):** `profiles`, `research_projects`, `content_sources`, `saved_collections`, `keywords`, `keyword_analytics`, `keyword_trends`, `keyword_regions`, `related_queries`, `keyword_comparisons`, `research_reports`, `activity_logs`.
- **Schema Integrity:** All tables use UUID primary keys, foreign keys (`ON DELETE CASCADE` / `SET NULL`), `created_at`/`updated_at` triggers, B-tree indexes, and `ENABLE ROW LEVEL SECURITY` with `auth.uid() = user_id` (or `auth.uid() = id` on `profiles`) policies.
- **Missing Configuration:** `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY` are not yet set in `backend/.env` / `frontend/.env`, and SQL migration status against a live Supabase instance cannot be verified without credentials.

---

## 7. Frontend Quality & Build Findings

- **Responsive Layout & Navigation:** `AppShell`, collapsible `Sidebar` with mobile drawer, and `TopBar` are implemented across all 9 routes (`/` through `/settings`), all returning HTTP `200` in live Vite dev server checks.
- **Bundle-Size Warning:** `vite build` produces `dist/assets/index-BkrLgzSW.js` at **`1,031.82 kB`** (gzip `284.92 kB`), triggering Vite's > 500 kB chunk warning due to Recharts + eager route imports (no `React.lazy` code-splitting yet).

---

## 8. Security Audit

- **Credential Handling:** `AI_API_KEY` is isolated to `backend/.env`; `SUPABASE_SERVICE_ROLE_KEY` is never referenced in `frontend/`.
- **Log Hygiene:** Scanned `logs/*.log` for `sk-`, `AI_API_KEY`, and `SERVICE_ROLE` — **0 matches found**.
- **SSRF Protection:** `validatePublicHttpUrl` blocks non-HTTP(S) schemes, `localhost`, `127.0.0.1`, `169.254.169.254`, and private IPv4/IPv6 ranges (unit-tested).
- **MCP Controls:** `validateStdioCommand` restricts binaries to `node|npx|python|python3|uvx` and blocks shell metacharacters; `allowedTools`, `withTimeout`, and `sanitizeUntrustedMcpContent` (512 KB cap) are enforced.
- **Authorization:** `requireAuth` + `requireRole` protect mutating/MCP endpoints; unauthenticated `POST /api/mcp/tools/.../execute` was live-tested and rejected (HTTP `503`).

---

## 9. Infrastructure Audit (`START-TRENX.bat`, `STOP-TRENX.bat`)

- **`START-TRENX.bat`:** Checks ports `8001`, `4000`, `5173` and process command lines/health endpoints before launching, uses 30s health-check timeouts (`/health`, `/api/health`, `http://localhost:5173`), writes separate logs to `logs/`, and avoids duplicate launches. **Live-tested (double-start verified).**
- **`STOP-TRENX.bat`:** Verifies TRENX process identity and tracked PID files before running `taskkill /PID ... /T /F`, skipping unrelated processes. **Live-tested.**

---

## 10. Build & Test Results Summary

| Check | Result | Scope / Conditions |
| :--- | :--- | :--- |
| `npm --prefix frontend run build` | **PASSED** (`0`) | `tsc -b && vite build` (1,031.82 kB JS chunk warning) |
| `npm --prefix backend run build` | **PASSED** (`0`) | `tsc` |
| `backend/tests/core.test.ts` | **4/4 PASSED** | CSV sanitization, SSRF guard, `MemoryCache.coalesce` |
| `backend/tests/mcp.test.ts` | **6/6 PASSED** | Mock/in-memory MCP servers, timeouts, allowlist, security |
| `backend/tests/auth.test.ts` | **4/4 PASSED** | Injected fake Supabase client for `requireAuth` & `requireRole` |
| `trends-service/tests/test_trends_service.py` | **5/5 PASSED** | `FakeTrendReq` + FastAPI `TestClient` |
| Live `START-TRENX.bat` / `STOP-TRENX.bat` & `/api/mcp/*` | **PASSED** | `GET /api/mcp/status`, `GET /api/mcp/tools`, 9 Vite routes (`200`), unauth MCP exec rejected (`503`) |

---

## 11. Known Bugs, Remaining Work & Recommended Priorities

1. **P0 — Configure Supabase Credentials & Apply Migration:** Populate `SUPABASE_URL`, `SUPABASE_ANON_KEY` in `backend/.env` and `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` in `frontend/.env`, apply `0001_initial_schema.sql`, and run live registration/login/RLS/MCP execution tests.
2. **P1 — Resolve AI Provider Quota / Add Fallback Reliability:** Address the OpenAI HTTP 429 quota error (update billing/key or switch `AI_PROVIDER` to `gemini`/`anthropic` or add multi-provider fallback).
3. **P2 — Live Upstream Google Trends Smoke Test:** Verify `PyTrendsNextProvider` against live Google Trends endpoints from `TrendsPage`, `ExplorePage`, and `ComparePage`.
4. **P3 — Frontend Code Splitting:** Introduce `React.lazy` route splitting to eliminate the > 500 kB Vite bundle warning.
5. **P4 — Google Search Console & Analytics OAuth:** Implement OAuth 2.0 / GA4 credentials to activate the two `unconfigured` MCP servers.
