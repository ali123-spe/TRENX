import { Router } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

export const projectsRouter = Router();

const createProjectSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
  target_country: z.string().min(2).max(10).default('US'),
  language: z.string().min(2).max(10).default('en'),
  industry: z.string().max(100).optional(),
});

projectsRouter.get('/dashboard', async (req: AuthenticatedRequest, res, next) => {
  try {
    if (!req.supabase || !req.user) {
      res.json({
        total_projects: 0,
        total_keywords: 0,
        trending_keywords: [],
        recent_content: [],
        recent_activity: [],
        saved_collections: [],
      });
      return;
    }

    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : null;

    const projectsQuery = req.supabase.from('research_projects').select('id', { count: 'exact', head: true });
    let keywordsQuery = req.supabase.from('keywords').select('id', { count: 'exact', head: true });
    let contentQuery = req.supabase
      .from('content_sources')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(5);
    let activityQuery = req.supabase
      .from('activity_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(8);
    const collectionsQuery = req.supabase
      .from('saved_collections')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(6);
    const trendingQuery = req.supabase
      .from('keyword_analytics')
      .select('keyword_text, latest_interest, status, retrieved_at')
      .order('latest_interest', { ascending: false, nullsFirst: false })
      .limit(6);

    if (projectId) {
      keywordsQuery = keywordsQuery.eq('project_id', projectId);
      contentQuery = contentQuery.eq('project_id', projectId);
      activityQuery = activityQuery.eq('project_id', projectId);
    }

    const [
      { count: totalProjects },
      { count: totalKeywords },
      { data: recentContent },
      { data: recentActivity },
      { data: savedCollections },
      { data: trendingRows },
    ] = await Promise.all([
      projectsQuery,
      keywordsQuery,
      contentQuery,
      activityQuery,
      collectionsQuery,
      trendingQuery,
    ]);

    res.json({
      total_projects: totalProjects ?? 0,
      total_keywords: totalKeywords ?? 0,
      trending_keywords: (trendingRows ?? []).map((r) => ({
        keyword: r.keyword_text,
        latest_interest: r.latest_interest,
        status: r.status,
        retrieved_at: r.retrieved_at,
      })),
      recent_content: recentContent ?? [],
      recent_activity: recentActivity ?? [],
      saved_collections: savedCollections ?? [],
    });
  } catch (err) {
    next(err);
  }
});

projectsRouter.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    if (!req.supabase || !req.user) {
      res.json({ projects: [] });
      return;
    }
    const { data, error } = await req.supabase
      .from('research_projects')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw new AppError(error.message, 500);
    res.json({ projects: data ?? [] });
  } catch (err) {
    next(err);
  }
});

projectsRouter.post('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = createProjectSchema.parse(req.body);
    const { data, error } = await req.supabase!
      .from('research_projects')
      .insert({
        user_id: req.user!.id,
        name: body.name,
        description: body.description ?? null,
        target_country: body.target_country,
        language: body.language,
        industry: body.industry ?? null,
      })
      .select()
      .single();

    if (error) throw new AppError(error.message, 500);

    await req.supabase!.from('activity_logs').insert({
      user_id: req.user!.id,
      project_id: data.id,
      action: 'project_created',
      entity_type: 'research_project',
      entity_id: data.id,
      metadata: { name: data.name },
    });

    res.status(201).json({ project: data });
  } catch (err) {
    next(err);
  }
});

const updateProjectSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
});

projectsRouter.patch('/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const body = updateProjectSchema.parse(req.body);
    const { data, error } = await req.supabase!
      .from('research_projects')
      .update({
        name: body.name,
        ...(body.description !== undefined ? { description: body.description } : {}),
      })
      .eq('id', id)
      .eq('user_id', req.user!.id)
      .select()
      .single();

    if (error) throw new AppError(error.message, 500);

    await req.supabase!.from('activity_logs').insert({
      user_id: req.user!.id,
      project_id: data.id,
      action: 'project_renamed',
      entity_type: 'research_project',
      entity_id: data.id,
      metadata: { name: data.name },
    });

    res.json({ project: data });
  } catch (err) {
    next(err);
  }
});

projectsRouter.delete('/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const { error } = await req.supabase!
      .from('research_projects')
      .delete()
      .eq('id', id)
      .eq('user_id', req.user!.id);

    if (error) throw new AppError(error.message, 500);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
