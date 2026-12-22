-- ============================================================================
-- TRENX Initial Database Schema
-- Product by INGSOL
-- Tables: profiles, research_projects, content_sources, keywords,
--         keyword_analytics, keyword_trends, keyword_regions, related_queries,
--         keyword_comparisons, saved_collections, research_reports, activity_logs
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Shared trigger function for updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id UUID NULL,
  email TEXT NOT NULL,
  full_name TEXT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Security guard: prevent authenticated users from escalating their own role
-- via direct Supabase PostgREST/API INSERT or UPDATE calls.
-- Only trusted server-side contexts (service_role JWT or postgres/supabase_admin)
-- may assign or modify non-default roles. Normal profile updates (full_name, etc.)
-- remain unaffected.
CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS TRIGGER AS $$
DECLARE
  is_trusted_context BOOLEAN;
BEGIN
  is_trusted_context := (
    COALESCE(auth.role(), '') = 'service_role'
    OR current_user IN ('postgres', 'supabase_admin')
  );

  IF TG_OP = 'INSERT' AND NEW.role IS DISTINCT FROM 'member' AND NOT is_trusted_context THEN
    RAISE EXCEPTION 'Permission denied: cannot self-assign privileged role'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.role IS DISTINCT FROM OLD.role AND NOT is_trusted_context THEN
    RAISE EXCEPTION 'Permission denied: users cannot modify their own role'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, auth;

CREATE TRIGGER trg_profiles_prevent_role_escalation
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_role_escalation();

-- Auto-provision profile on auth.users insert
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    NEW.raw_user_meta_data ->> 'full_name'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. research_projects
CREATE TABLE IF NOT EXISTS public.research_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  organization_id UUID NULL,
  name TEXT NOT NULL,
  description TEXT NULL,
  target_country TEXT NOT NULL DEFAULT 'US',
  language TEXT NOT NULL DEFAULT 'en',
  industry TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_research_projects_user_id ON public.research_projects(user_id);
CREATE INDEX idx_research_projects_org_id ON public.research_projects(organization_id) WHERE organization_id IS NOT NULL;

CREATE TRIGGER trg_research_projects_updated_at
  BEFORE UPDATE ON public.research_projects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. content_sources
CREATE TABLE IF NOT EXISTS public.content_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.research_projects(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL CHECK (source_type IN ('article', 'topic', 'seed_keyword', 'url')),
  title TEXT NULL,
  source_url TEXT NULL,
  raw_content TEXT NOT NULL,
  target_country TEXT NOT NULL DEFAULT 'US',
  language TEXT NOT NULL DEFAULT 'en',
  industry TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_content_sources_project_id ON public.content_sources(project_id);
CREATE INDEX idx_content_sources_user_created ON public.content_sources(user_id, created_at DESC);

CREATE TRIGGER trg_content_sources_updated_at
  BEFORE UPDATE ON public.content_sources
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. saved_collections
CREATE TABLE IF NOT EXISTS public.saved_collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id UUID NULL REFERENCES public.research_projects(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_saved_collections_user_id ON public.saved_collections(user_id);

CREATE TRIGGER trg_saved_collections_updated_at
  BEFORE UPDATE ON public.saved_collections
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. keywords
CREATE TABLE IF NOT EXISTS public.keywords (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.research_projects(id) ON DELETE CASCADE,
  content_source_id UUID NULL REFERENCES public.content_sources(id) ON DELETE SET NULL,
  collection_id UUID NULL REFERENCES public.saved_collections(id) ON DELETE SET NULL,
  keyword TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('primary', 'secondary', 'long_tail', 'related', 'question')),
  search_intent TEXT NOT NULL CHECK (search_intent IN ('informational', 'commercial', 'transactional', 'navigational')),
  relevance_score NUMERIC(5, 2) NOT NULL DEFAULT 0,
  rationale TEXT NULL,
  is_saved BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_keywords_project_id ON public.keywords(project_id);
CREATE INDEX idx_keywords_user_saved ON public.keywords(user_id, is_saved);
CREATE INDEX idx_keywords_keyword_text ON public.keywords(keyword);

CREATE TRIGGER trg_keywords_updated_at
  BEFORE UPDATE ON public.keywords
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. keyword_analytics (snapshot metadata per trends fetch)
CREATE TABLE IF NOT EXISTS public.keyword_analytics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  keyword_id UUID NULL REFERENCES public.keywords(id) ON DELETE CASCADE,
  keyword_text TEXT NOT NULL,
  provider TEXT NOT NULL,
  timeframe TEXT NOT NULL,
  geo TEXT NOT NULL DEFAULT '',
  category_id INTEGER NOT NULL DEFAULT 0,
  search_type TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('ok', 'partial', 'unavailable')),
  latest_interest SMALLINT NULL CHECK (latest_interest BETWEEN 0 AND 100),
  average_interest NUMERIC(5, 2) NULL,
  peak_interest SMALLINT NULL CHECK (peak_interest BETWEEN 0 AND 100),
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_keyword_analytics_keyword ON public.keyword_analytics(user_id, keyword_text, timeframe, geo);

CREATE TRIGGER trg_keyword_analytics_updated_at
  BEFORE UPDATE ON public.keyword_analytics
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. keyword_trends (time-series points)
CREATE TABLE IF NOT EXISTS public.keyword_trends (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  analytics_id UUID NOT NULL REFERENCES public.keyword_analytics(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  point_date TIMESTAMPTZ NOT NULL,
  relative_interest SMALLINT NOT NULL CHECK (relative_interest BETWEEN 0 AND 100),
  is_partial BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_keyword_trends_analytics_id ON public.keyword_trends(analytics_id, point_date);

CREATE TRIGGER trg_keyword_trends_updated_at
  BEFORE UPDATE ON public.keyword_trends
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. keyword_regions
CREATE TABLE IF NOT EXISTS public.keyword_regions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  analytics_id UUID NOT NULL REFERENCES public.keyword_analytics(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  region_name TEXT NOT NULL,
  geo_code TEXT NULL,
  relative_interest SMALLINT NOT NULL CHECK (relative_interest BETWEEN 0 AND 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_keyword_regions_analytics_id ON public.keyword_regions(analytics_id);

CREATE TRIGGER trg_keyword_regions_updated_at
  BEFORE UPDATE ON public.keyword_regions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 9. related_queries
CREATE TABLE IF NOT EXISTS public.related_queries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  analytics_id UUID NOT NULL REFERENCES public.keyword_analytics(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  query_type TEXT NOT NULL CHECK (query_type IN ('top', 'rising')),
  query_text TEXT NOT NULL,
  score_value TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_related_queries_analytics_id ON public.related_queries(analytics_id);

CREATE TRIGGER trg_related_queries_updated_at
  BEFORE UPDATE ON public.related_queries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 10. keyword_comparisons
CREATE TABLE IF NOT EXISTS public.keyword_comparisons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id UUID NULL REFERENCES public.research_projects(id) ON DELETE SET NULL,
  keywords TEXT[] NOT NULL CHECK (cardinality(keywords) BETWEEN 1 AND 5),
  timeframe TEXT NOT NULL,
  geo TEXT NOT NULL DEFAULT '',
  search_type TEXT NOT NULL DEFAULT '',
  comparison_payload JSONB NOT NULL,
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_keyword_comparisons_user_id ON public.keyword_comparisons(user_id, created_at DESC);

CREATE TRIGGER trg_keyword_comparisons_updated_at
  BEFORE UPDATE ON public.keyword_comparisons
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 11. research_reports
CREATE TABLE IF NOT EXISTS public.research_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES public.research_projects(id) ON DELETE CASCADE,
  content_source_id UUID NULL REFERENCES public.content_sources(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  insights_payload JSONB NOT NULL,
  ai_provider TEXT NOT NULL,
  ai_model TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_research_reports_project_id ON public.research_reports(project_id, created_at DESC);

CREATE TRIGGER trg_research_reports_updated_at
  BEFORE UPDATE ON public.research_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 12. activity_logs
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id UUID NULL REFERENCES public.research_projects(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_activity_logs_user_created ON public.activity_logs(user_id, created_at DESC);

CREATE TRIGGER trg_activity_logs_updated_at
  BEFORE UPDATE ON public.activity_logs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- Row Level Security (RLS) Policies
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.keywords ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.keyword_analytics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.keyword_trends ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.keyword_regions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.related_queries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.keyword_comparisons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own profile"
  ON public.profiles FOR ALL
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Users manage own projects"
  ON public.research_projects FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own content sources"
  ON public.content_sources FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own saved collections"
  ON public.saved_collections FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own keywords"
  ON public.keywords FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own keyword analytics"
  ON public.keyword_analytics FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own keyword trends"
  ON public.keyword_trends FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own keyword regions"
  ON public.keyword_regions FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own related queries"
  ON public.related_queries FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own keyword comparisons"
  ON public.keyword_comparisons FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own research reports"
  ON public.research_reports FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own activity logs"
  ON public.activity_logs FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
