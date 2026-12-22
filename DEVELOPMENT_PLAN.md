# TRENX — Development Plan

**Product:** TRENX ("See What's Trending. Know What's Next.")  
**Organization:** INGSOL  
**Target State:** Production-ready AI-powered SEO intelligence & keyword research platform, built for internal INGSOL marketing use with a multi-tenant-ready architecture.

---

## Environment Verification

Verified on workspace initialization (`c:\Users\aliam\OneDrive\Desktop\TRENX`):
- **Node.js:** `v24.16.0`
- **npm:** `11.13.0`
- **Python:** `3.14.7` (`C:\Users\aliam\AppData\Local\Python\pythoncore-3.14-64\python.exe`)
- **pytrends-next:** `0.1.0` installed
- **Workspace:** Clean directory ready for monorepo initialization

---

## Milestones & Deliverables

### Milestone 1: Project Foundation, Architecture & Design System
- Initialize monorepo structure:
  - `frontend/` (React, Vite, TypeScript, Tailwind CSS, Recharts, Lucide Icons)
  - `backend/` (Node.js, Express, TypeScript, Zod validation, rate limiting, structured logging)
  - `trends-service/` (Python FastAPI/Uvicorn microservice wrapping `pytrends-next`)
  - `supabase/migrations/` (SQL migrations)
- Implement dark-first design system inspired by Linear, Vercel, Arc, and Stripe:
  - Color tokens, typography scale, spacing, subtle 1px borders, restrained accents
  - Reusable UI primitives: `Button`, `Card`, `Badge`, `Input`, `Select`, `Textarea`, `Tabs`, `Skeleton`, `EmptyState`, `ErrorBanner`, `DataSourceBadge` (distinguishing measured metrics vs. AI-generated recommendations)
- Verify TypeScript compilation and Vite dev/build pipeline.

### Milestone 2: Dashboard & Navigation
- Implement application shell with persistent collapsible sidebar, top command/search bar, project context selector, and responsive mobile drawer.
- Implement core routes and module shells:
  - `/` Dashboard
  - `/discover` Discover
  - `/trends` Trends (and `/trends/:keywordId`)
  - `/explore` Explore
  - `/compare` Compare
  - `/insights` Insights
  - `/workspace` Workspace
  - `/settings` Settings / Auth
- Implement Dashboard overview cards and lists wired to real backend API endpoints (with clean empty/loading/error states when no data exists yet).

### Milestone 3: Supabase Authentication & Database
- Write comprehensive SQL migrations in `supabase/migrations/`:
  - `profiles`
  - `research_projects`
  - `content_sources`
  - `keywords`
  - `keyword_analytics`
  - `keyword_trends`
  - `keyword_regions`
  - `related_queries`
  - `keyword_comparisons`
  - `saved_collections`
  - `research_reports`
  - `activity_logs`
- Include UUID primary keys, foreign keys, `created_at`/`updated_at` triggers, B-tree/GIN indexes, and Row Level Security (RLS) policies scoped by `user_id` / `organization_id` for future multi-tenancy.
- Implement Supabase Auth integration in frontend (Sign In, Sign Up, Session persistence, Auth guard) and JWT verification middleware in Express backend (never exposing `SUPABASE_SERVICE_ROLE_KEY` to clients).

### Milestone 4: Google Trends Connector (`trends-service`)
- Build Python FastAPI microservice with provider-independent `TrendsProvider` interface:
  - `PyTrendsNextProvider` implementation using `pytrends-next`
  - Stubbed/documented `OfficialGoogleTrendsProvider` interface for future alpha swap
- Implement required operations:
  - Interest over time
  - Interest by region
  - Related queries (top & rising)
  - Related topics (top & rising)
  - Suggestions / Explore
  - Multi-keyword comparison (up to 5 keywords)
- Enforce reliability & accuracy:
  - Request throttling (token bucket / minimum interval)
  - TTL response caching
  - HTTP 429 handling, timeouts, and exponential backoff retries
  - Strict schema validation (Pydantic)
  - Retrieval timestamps (`retrieved_at`) on every payload
  - Explicit `unavailable` status when upstream fails or returns empty — never fabricate data or conflate Google Trends relative interest (0–100) with monthly search volume
  - Validate supported filter combinations (timeframes, geo, category, search type: Web, Image, News, YouTube, Shopping).
- Connect Express backend proxy `/api/trends/*` with request deduplication and caching.

### Milestone 5: AI Keyword Discovery & Insights
- Build provider-independent AI integration layer in `backend/src/services/ai/`:
  - `AIProvider` interface with configurable providers (`openai`, `gemini`, `anthropic`, or compatible OpenAI-format endpoint) via env vars
  - Strict JSON schema validation of AI outputs
- Implement Discover module:
  - Input modes: Article content, Topic, Seed keyword, Website URL (with safe server-side HTML text extraction & SSRF protection)
  - Parameters: Target country, Language, Industry/category
  - Output: Primary, Secondary, Long-tail, Related, Question-based keywords + Search intent classification + Relevance score
- Implement Insights module:
  - SEO recommendations: Primary focus keyword, Secondary keywords, Search intent, Keyword relevance, Content gaps, SEO title suggestions, Meta description suggestions, Heading recommendations, FAQ suggestions
  - Explicit UI badges separating **Measured Trends Data** vs **AI-Generated Recommendation**.

### Milestone 6: Individual Keyword Analytics & Explore
- Implement Trends module (`/trends` & `/trends/:keywordId`):
  - Time filters: Past 24 Hours, 7 Days, 30 Days, 3 Months, 6 Months, 12 Months
  - Other filters: Country, Region, Search Category, Search Type (Web, Image, News, YouTube, Shopping) — disabling unsupported combinations dynamically
  - Visualizations (Recharts): Interest Over Time area/line chart, Interest by Region bar/list breakdown, Top Related Queries, Rising Related Queries, Related Topics, Search Interest summary
  - Clear unavailable states and retrieval timestamp display
- Implement Explore workspace (`/explore`):
  - Keyword suggestions search, related topics, rising queries, keyword opportunities, saved keywords browser, country & category filters.

### Milestone 7: Keyword Comparison & Workspace / Reporting
- Implement Compare module (`/compare`):
  - Up to 5 keywords simultaneously
  - Combined interest-over-time multi-line chart
  - Individual keyword trend sparklines/cards
  - Regional comparison breakdown
  - Search interest difference summary
- Implement Workspace module (`/workspace`):
  - Create/manage research projects
  - Save keywords & organize keyword collections
  - Save analysed articles/content sources
  - View research activity history
  - Export CSV reports (sanitized against CSV formula injection).

### Milestone 8: Testing, Security & Deployment
- Unit & integration tests:
  - Python `pytest` suite for `trends-service` (throttling, caching, 429 retry/backoff, validation, unavailable state)
  - Backend tests for AI provider abstraction, URL extraction SSRF guard, input validation, CSV export, and API routes
  - Frontend TypeScript check (`tsc --noEmit`) and production build (`vite build`)
- Security audit:
  - Verify zero hardcoded secrets, `SUPABASE_SERVICE_ROLE_KEY` server-only, CORS, Helmet, rate limiting, Zod validation
- Documentation:
  - `README.md` with setup, local dev, and deployment instructions
  - OpenAPI / API endpoint documentation in `docs/API.md`.
