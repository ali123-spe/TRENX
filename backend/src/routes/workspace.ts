import { Router } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { buildCsv } from '../utils/csv.js';

export const workspaceRouter = Router();

const saveKeywordSchema = z.object({
  keywordId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  collectionId: z.string().uuid().optional().nullable(),
  keyword: z.string().min(1).max(120).optional(),
  category: z.enum(['primary', 'secondary', 'long_tail', 'related', 'question']).optional(),
  intent: z.enum(['informational', 'commercial', 'transactional', 'navigational']).optional(),
  relevance_score: z.number().min(0).max(100).optional(),
  is_saved: z.boolean().default(true),
});

const createCollectionSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(400).optional(),
  projectId: z.string().uuid().optional().nullable(),
});

workspaceRouter.get('/keywords', async (req: AuthenticatedRequest, res, next) => {
  try {
    if (!req.supabase || !req.user) {
      res.json({ keywords: [] });
      return;
    }

    let query = req.supabase
      .from('keywords')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

    if (typeof req.query.projectId === 'string' && req.query.projectId) {
      query = query.eq('project_id', req.query.projectId);
    }
    if (req.query.savedOnly === 'true') {
      query = query.eq('is_saved', true);
    }

    const { data, error } = await query;
    if (error) throw new AppError(error.message, 500);
    const mapped = (data ?? []).map((row) => ({
      ...row,
      intent: row.search_intent ?? row.intent ?? 'informational',
      relevance_score: Number(row.relevance_score ?? 0),
    }));
    res.json({ keywords: mapped });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.post('/keywords/save', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = saveKeywordSchema.parse(req.body);

    if (body.keywordId) {
      const { data, error } = await req.supabase!
        .from('keywords')
        .update({
          is_saved: body.is_saved,
          ...(body.collectionId !== undefined ? { collection_id: body.collectionId } : {}),
        })
        .eq('id', body.keywordId)
        .eq('user_id', req.user!.id)
        .select()
        .single();

      if (error) throw new AppError(error.message, 500);
      res.json({ keyword: data });
      return;
    }

    if (!body.keyword || !body.projectId) {
      throw new AppError('projectId and keyword are required to save a new keyword.', 400);
    }

    const { data: existing } = await req.supabase!
      .from('keywords')
      .select('id')
      .eq('user_id', req.user!.id)
      .eq('project_id', body.projectId)
      .ilike('keyword', body.keyword.trim())
      .maybeSingle();

    if (existing) {
      const { data: updated, error: upErr } = await req.supabase!
        .from('keywords')
        .update({
          is_saved: body.is_saved,
          ...(body.collectionId !== undefined ? { collection_id: body.collectionId } : {}),
        })
        .eq('id', existing.id)
        .eq('user_id', req.user!.id)
        .select()
        .single();
      if (upErr) throw new AppError(upErr.message, 500);
      res.json({ keyword: updated });
      return;
    }

    const { data, error } = await req.supabase!
      .from('keywords')
      .insert({
        user_id: req.user!.id,
        project_id: body.projectId,
        collection_id: body.collectionId ?? null,
        keyword: body.keyword.trim(),
        category: body.category ?? 'related',
        search_intent: body.intent ?? 'informational',
        relevance_score: body.relevance_score ?? 80,
        is_saved: body.is_saved,
      })
      .select()
      .single();

    if (error) throw new AppError(error.message, 500);
    res.status(201).json({ keyword: data });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.get('/collections', async (req: AuthenticatedRequest, res, next) => {
  try {
    if (!req.supabase || !req.user) {
      res.json({ collections: [] });
      return;
    }
    const { data, error } = await req.supabase
      .from('saved_collections')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw new AppError(error.message, 500);
    res.json({ collections: data ?? [] });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.post('/collections', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = createCollectionSchema.parse(req.body);
    const { data, error } = await req.supabase!
      .from('saved_collections')
      .insert({
        user_id: req.user!.id,
        project_id: body.projectId ?? null,
        name: body.name,
        description: body.description ?? null,
      })
      .select()
      .single();

    if (error) throw new AppError(error.message, 500);
    res.status(201).json({ collection: data });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.get('/content', async (req: AuthenticatedRequest, res, next) => {
  try {
    if (!req.supabase || !req.user) {
      res.json({ content: [] });
      return;
    }
    let query = req.supabase
      .from('content_sources')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);

    if (typeof req.query.projectId === 'string' && req.query.projectId) {
      query = query.eq('project_id', req.query.projectId);
    }
    const { data, error } = await query;
    if (error) throw new AppError(error.message, 500);
    res.json({ content: data ?? [] });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.get('/activity', async (req: AuthenticatedRequest, res, next) => {
  try {
    if (!req.supabase || !req.user) {
      res.json({ activity: [] });
      return;
    }
    const { data, error } = await req.supabase
      .from('activity_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) throw new AppError(error.message, 500);
    res.json({ activity: data ?? [] });
  } catch (err) {
    next(err);
  }
});

workspaceRouter.get('/export/csv', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    let query = req.supabase!
      .from('keywords')
      .select('keyword, category, search_intent, relevance_score, is_saved, created_at')
      .order('created_at', { ascending: false });

    if (typeof req.query.projectId === 'string' && req.query.projectId) {
      query = query.eq('project_id', req.query.projectId);
    }

    const { data, error } = await query;
    if (error) throw new AppError(error.message, 500);

    const csv = buildCsv(
      ['Keyword', 'Category', 'Search Intent', 'AI Relevance Score', 'Saved', 'Created At'],
      (data ?? []).map((row) => [
        row.keyword,
        row.category,
        row.search_intent,
        row.relevance_score,
        row.is_saved ? 'Yes' : 'No',
        row.created_at,
      ])
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="trenx-keywords-report.csv"');
    res.send(csv);
  } catch (err) {
    next(err);
  }
});
