# TRENX Supabase Authentication & RLS Setup

TRENX uses Supabase Auth (JWT) and PostgreSQL Row Level Security (RLS) so all user data, saved collections, and MCP control actions are authenticated and scoped per user.

---

## 1. Required Environment Variables

### Backend (`backend/.env`)
```env
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_ANON_KEY=your-supabase-anon-key
# Optional, server-side only (never expose to frontend)
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
```

### Frontend (`frontend/.env`)
```env
VITE_API_BASE_URL=/api
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

> **Security Rule:** Never place `SUPABASE_SERVICE_ROLE_KEY` in `frontend/.env` or any `VITE_*` variable.

---

## 2. Database Migration & RLS

Run [0001_initial_schema.sql](../supabase/migrations/0001_initial_schema.sql) in your Supabase SQL Editor.

This creates:
- `public.profiles` with `role IN ('owner', 'admin', 'member')` (auto-provisioned via `on_auth_user_created` trigger).
- All 11 domain tables (`research_projects`, `content_sources`, `saved_collections`, `keywords`, `keyword_analytics`, `keyword_trends`, `keyword_regions`, `related_queries`, `keyword_comparisons`, `research_reports`, `activity_logs`) with RLS enabled and `auth.uid() = user_id` policies.

---

## 3. Role-Based Access Control (RBAC)

- **`owner` / `admin`:** Full access, including `POST /api/mcp/servers/:id/connect` and `POST /api/mcp/servers/:id/disconnect`.
- **`member` (default):** Authenticated access to projects, workspace, and `POST /api/mcp/tools/:name/execute`.

To promote a user to `admin` or `owner` in Supabase SQL Editor:
```sql
UPDATE public.profiles SET role = 'admin' WHERE email = 'user@ingsol.com';
```
