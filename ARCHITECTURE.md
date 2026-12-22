# TRENX — System Architecture

**Product:** TRENX — *See What's Trending. Know What's Next.*  
**Parent Brand:** INGSOL

---

## 1. High-Level Architecture

TRENX is structured as a three-tier modular monorepo designed for internal INGSOL use today and clean multi-tenant SaaS expansion tomorrow:

```
┌──────────────────────────────────────────────────────────────────────┐
│                         Frontend (React + Vite)                      │
│  TypeScript • Tailwind CSS • Recharts • Lucide • Supabase Auth SDK   │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ HTTPS / REST JSON (Bearer JWT)
┌───────────────────────────────▼──────────────────────────────────────┐
│                     Backend API (Node.js + Express)                  │
│  • JWT Verification & Multi-Tenant Context                           │
│  • Rate Limiting, Request Deduplication, In-Memory/DB Caching        │
│  • Provider-Independent AI Service (OpenAI / Gemini / Anthropic)     │
│  • Safe URL Content Extractor (SSRF-protected)                       │
│  • CSV Report Generator & Activity Logger                            │
└──────────────┬───────────────────────────────────┬───────────────────┘
               │ Supabase REST / SQL               │ Internal HTTP
               ▼                                   ▼
┌──────────────────────────────┐     ┌─────────────────────────────────┐
│     Supabase Platform        │     │  Python Trends Microservice     │
│  • PostgreSQL + RLS          │     │  • FastAPI + Pydantic           │
│  • Supabase Auth (JWT)       │     │  • Provider-Independent Port    │
│  • Multi-tenant ready tables │     │  • PyTrendsNextProvider         │
└──────────────────────────────┘     │  • OfficialTrendsProvider stub  │
                                     │  • Throttle, Cache, 429 Backoff │
                                     └─────────────────────────────────┘
```

---

## 2. Directory Structure

```
TRENX/
├── frontend/                  # React + Vite + TypeScript + Tailwind CSS
│   ├── src/
│   │   ├── components/
│   │   │   ├── ui/            # Design system primitives (Button, Card, Input, etc.)
│   │   │   ├── layout/        # AppShell, Sidebar, TopBar
│   │   │   └── charts/        # Recharts wrappers (TrendLineChart, RegionBarChart)
│   │   ├── contexts/          # AuthContext, ProjectContext
│   │   ├── lib/               # API client, Supabase client, formatters
│   │   ├── pages/             # Dashboard, Discover, Trends, Explore, Compare, Insights, Workspace, Auth
│   │   └── types/             # Shared TypeScript domain types
├── backend/                   # Node.js + Express + TypeScript API
│   ├── src/
│   │   ├── config/            # Env validation (Zod), logger
│   │   ├── middleware/        # Auth (Supabase JWT), rateLimit, errorHandler, validate
│   │   ├── routes/            # /health, /projects, /discover, /trends, /insights, /workspace
│   │   ├── services/
│   │   │   ├── ai/            # AIProvider interface + OpenAI, Gemini, Anthropic adapters
│   │   │   ├── trends/        # TrendsClient (proxy + dedup + cache to Python service)
│   │   │   ├── scraper/       # Safe URL content extractor
│   │   │   └── supabase/      # Server-side Supabase client
│   │   └── utils/             # Cache, CSV sanitizer, retry helpers
├── trends-service/            # Python FastAPI microservice
│   ├── app/
│   │   ├── providers/         # Abstract TrendsProvider + PyTrendsNextProvider + OfficialStub
│   │   ├── core/              # Config, throttle, TTL cache, retry/backoff
│   │   ├── models/            # Pydantic request/response schemas
│   │   └── main.py            # FastAPI routes
│   └── tests/                 # pytest unit & contract tests
├── supabase/
│   └── migrations/            # Ordered SQL migration files with RLS & indexes
├── docs/
│   └── API.md                 # API reference documentation
├── DEVELOPMENT_PLAN.md
├── ARCHITECTURE.md
└── .env.example
```

---

## 3. Provider-Independent Abstractions

### 3.1 Google Trends Connector (`trends-service`)
- **Interface:** `TrendsProvider` (ABC) defines:
  - `get_interest_over_time(keywords, timeframe, geo, cat, gprop)`
  - `get_interest_by_region(keywords, timeframe, geo, cat, gprop, resolution)`
  - `get_related_queries(keyword, timeframe, geo, cat, gprop)`
  - `get_related_topics(keyword, timeframe, geo, cat, gprop)`
  - `get_suggestions(keyword)`
  - `get_capabilities()` -> returns supported timeframes, search types, and geo/category rules
- **Current Implementation:** `PyTrendsNextProvider` using `pytrends-next`.
- **Future Implementation:** `OfficialGoogleTrendsProvider` can be swapped via `TRENDS_PROVIDER=official` without changing any backend or frontend code.
- **Data Integrity Rules:**
  - Every response includes `provider`, `retrieved_at` (UTC ISO-8601), `status` (`ok` | `partial` | `unavailable`), and `metric_type: "relative_interest_0_100"`.
  - Never returns fabricated numbers. Upstream 429s trigger exponential backoff with jitter; if exhausted, returns `status: "unavailable"` with diagnostic reason.

### 3.2 AI Integration Layer (`backend/src/services/ai`)
- **Interface:** `AIProvider` defines `analyzeContentForKeywords(input)` and `generateSeoInsights(input)`.
- **Configurable Providers:** Selected via `AI_PROVIDER` (`openai` | `gemini` | `anthropic`) and `AI_API_KEY` / `AI_MODEL` environment variables.
- **Zero Hardcoded Credentials:** All keys reside strictly in backend environment variables.

---

## 4. Database & Multi-Tenancy Architecture

All 12 core tables live in Supabase PostgreSQL with:
- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `user_id UUID NOT NULL REFERENCES auth.users(id)`
- `organization_id UUID NULL` (ready for multi-tenant SaaS workspace expansion)
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()` (auto-maintained via trigger)
- **Row Level Security (RLS):** Enabled on every table. Policies enforce `auth.uid() = user_id` (and extensible to organization membership).

---

## 5. Security & Production Controls

1. **Secret Isolation:** `SUPABASE_SERVICE_ROLE_KEY`, `AI_API_KEY`, and `TRENDS_SERVICE_INTERNAL_KEY` are strictly server-side.
2. **Input Validation:** Every Express endpoint validates params/query/body using Zod schemas.
3. **SSRF Protection:** URL submission in Discover blocks private/loopback/link-local IP ranges and non-HTTP(S) schemes.
4. **Rate Limiting & Deduplication:** Express rate-limits per IP/user and coalesces identical in-flight Trends requests.
5. **CSV Injection Protection:** Workspace CSV exports prefix cells starting with `=`, `+`, `-`, `@`, `\t`, `\r`.
