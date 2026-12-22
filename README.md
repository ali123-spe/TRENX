# TRENX — See What's Trending. Know What's Next.

**Product by INGSOL**

TRENX is a production-ready, AI-powered SEO intelligence and keyword research platform combining provider-independent AI keyword/content analysis with a dedicated Python Google Trends microservice (`pytrends-next`) and Supabase PostgreSQL + Auth + Row Level Security.

---

## Quick Start

### One-Click Windows Startup & Shutdown
Double-click or run from the project root:

- **`START-TRENX.bat`** — Starts all three TRENX services in minimized background windows if their ports are free (skipping any already-running service to prevent duplicates), waits for each port to bind, writes separate logs, and opens `http://localhost:5173` in your default browser:
  - Python Trends Service (`127.0.0.1:8001`) → `logs\trends-service.log`
  - Node.js Backend API (`localhost:4000`) → `logs\backend.log`
  - React/Vite Frontend (`localhost:5173`) → `logs\frontend.log`
- **`STOP-TRENX.bat`** — Stops only the processes listening on ports `8001`, `4000`, and `5173`.

### 1. Environment Setup
Copy `.env.example` to `.env` and populate your Supabase, AI provider (`openai` | `gemini` | `anthropic`), and internal Trends API key values:

```bash
cp .env.example .env
```

### 2. Database Migration (Supabase)
Apply `supabase/migrations/0001_initial_schema.sql` to your Supabase PostgreSQL instance via the Supabase SQL Editor or `supabase db push`.

### 3. Run the Python Trends Microservice (`port 8001`)
```bash
cd trends-service
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8001
```

### 4. Run the Express Backend (`port 4000`)
```bash
cd backend
npm install
npm run dev
```

### 5. Run the React Frontend (`port 5173`)
```bash
cd frontend
npm install
npm run dev
```

---

## Running Tests & Verification

- **Python Trends Microservice:**
  ```bash
  pytest trends-service/tests -v
  ```
- **Backend Typecheck, Build & Unit Tests:**
  ```bash
  npm --prefix backend run build
  npx --prefix backend tsx --test backend/tests/core.test.ts
  ```
- **Frontend Typecheck & Production Build:**
  ```bash
  npm --prefix frontend run build
  ```

---

## Documentation
- [ARCHITECTURE.md](ARCHITECTURE.md)
- [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md)
- [docs/API.md](docs/API.md)
