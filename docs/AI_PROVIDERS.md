# TRENX Multi-Provider AI Architecture

TRENX decouples SEO keyword discovery (`POST /api/discover`) and SEO insights (`POST /api/insights`) from any single AI vendor through the `AIProvider` abstraction (`backend/src/services/ai/providers.ts`).

---

## 1. Supported Providers
- **`openai`** — OpenAI `chat/completions` (default model: `gpt-4o-mini`)
- **`groq`** — Groq OpenAI-compatible `https://api.groq.com/openai/v1/chat/completions` (default model: `llama-3.3-70b-versatile`)
- **`gemini`** — Google Gemini `generateContent` (default model: `gemini-2.0-flash`)
- **`anthropic`** — Anthropic Messages API (default model: `claude-3-5-sonnet-latest`)

---

## 2. Environment Variables (`backend/.env`)

```env
# Primary and comma-separated fallback chain
AI_PROVIDER=openai
AI_FALLBACK_PROVIDERS=groq,gemini

# Shared primary key/model (backward-compatible)
AI_API_KEY=
AI_MODEL=gpt-4o-mini
AI_TIMEOUT_MS=25000
AI_MAX_RETRIES=1

# Per-provider keys & models (used for fallback or explicit selection)
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o-mini
GROQ_API_KEY=
GROQ_MODEL=llama-3.3-70b-versatile
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.0-flash
ANTHROPIC_API_KEY=
ANTHROPIC_MODEL=claude-3-5-sonnet-latest
```

---

## 3. Automatic Fallback & Retry Policy

| Upstream Error | Retried on Same Provider? | Triggers Fallback? |
| :--- | :--- | :--- |
| `insufficient_quota` / `credit_balance_exhausted` (HTTP 429) | **No** (immediate fallback) | **Yes** |
| `rate_limit_exceeded` (HTTP 429) | **Yes** (exponential backoff up to `AI_MAX_RETRIES`) | **Yes** |
| `HTTP 5xx` | **Yes** (exponential backoff up to `AI_MAX_RETRIES`) | **Yes** |
| Request timeout (`AI_TIMEOUT_MS`) | **Yes** (up to `AI_MAX_RETRIES`) | **Yes** |
| Malformed JSON or Zod schema mismatch | **No** | **Yes** |

If **all** configured providers fail, TRENX returns an HTTP error (`429`, `502`, `503`, or `504`) and **never** fabricates AI results.

---

## 4. Health Diagnostics
`GET /api/health` includes `integrations.aiProviders`, showing the primary provider, fallback chain, models, and `configured` boolean for each provider without exposing API keys.
