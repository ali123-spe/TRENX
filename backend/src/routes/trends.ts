import { Router } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest } from '../middleware/auth.js';
import { trendsClient } from '../services/trends/trendsClient.js';

export const trendsRouter = Router();

const singleBundleSchema = z.object({
  keyword: z.string().min(1).max(120),
  timeframe: z
    .enum(['now 1-d', 'now 7-d', 'today 1-m', 'today 3-m', 'today 6-m', 'today 12-m'])
    .default('today 12-m'),
  geo: z.string().max(16).default(''),
  cat: z.coerce.number().int().min(0).default(0),
  gprop: z.enum(['', 'images', 'news', 'youtube', 'froogle']).default(''),
});

const compareSchema = z.object({
  keywords: z.array(z.string().min(1).max(120)).min(1).max(5),
  timeframe: z
    .enum(['now 1-d', 'now 7-d', 'today 1-m', 'today 3-m', 'today 6-m', 'today 12-m'])
    .default('today 12-m'),
  geo: z.string().max(16).default(''),
  cat: z.coerce.number().int().min(0).default(0),
  gprop: z.enum(['', 'images', 'news', 'youtube', 'froogle']).default(''),
});

function unavailablePayload(reason: string) {
  return {
    status: 'unavailable',
    provider: 'trends-service',
    metric_type: 'relative_interest_0_100',
    retrieved_at: new Date().toISOString(),
    cached: false,
    reason,
    data: null,
  };
}

function describeTrendsError(err: unknown): string {
  if (err instanceof Error && err.name === 'AbortError') {
    return 'Trends microservice request timed out while querying Google Trends.';
  }
  return 'Trends microservice is unreachable. Start trends-service on port 8001.';
}

trendsRouter.get('/capabilities', async (_req, res) => {
  try {
    const caps = await trendsClient.getCapabilities();
    res.json(caps);
  } catch {
    res.status(503).json({
      error: 'Google Trends microservice is currently unreachable.',
    });
  }
});

trendsRouter.get('/suggestions', async (req, res, next) => {
  try {
    const keyword = z.string().min(1).max(120).parse(req.query.keyword);
    try {
      const result = await trendsClient.getSuggestions(keyword);
      res.json(result);
    } catch {
      res.json(unavailablePayload('Trends microservice is unreachable.'));
    }
  } catch (err) {
    next(err);
  }
});

trendsRouter.post('/keyword-bundle', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = singleBundleSchema.parse(req.body);
    try {
      const bundle = (await trendsClient.getKeywordBundle(body)) as {
        interest_over_time?: {
          status: string;
          provider: string;
          retrieved_at: string;
          data?: Array<{ values: Record<string, number> }>;
        };
      };

      // Persist snapshot when authenticated
      if (req.supabase && req.user && bundle.interest_over_time) {
        const iot = bundle.interest_over_time;
        const series = (iot.data ?? []).map((p) => p.values[body.keyword] ?? 0);
        const latest = series.length > 0 ? series[series.length - 1] : null;
        const peak = series.length > 0 ? Math.max(...series) : null;
        const avg =
          series.length > 0
            ? Number((series.reduce((a, b) => a + b, 0) / series.length).toFixed(2))
            : null;

        await req.supabase.from('keyword_analytics').insert({
          user_id: req.user.id,
          keyword_text: body.keyword,
          provider: iot.provider,
          timeframe: body.timeframe,
          geo: body.geo,
          category_id: body.cat,
          search_type: body.gprop,
          status: iot.status === 'ok' ? 'ok' : 'unavailable',
          latest_interest: latest,
          average_interest: avg,
          peak_interest: peak,
          retrieved_at: iot.retrieved_at,
        });
      }

      res.json(bundle);
    } catch (err) {
      const reason = describeTrendsError(err);
      res.json({
        keyword: body.keyword,
        timeframe: body.timeframe,
        geo: body.geo,
        cat: body.cat,
        gprop: body.gprop,
        interest_over_time: unavailablePayload(reason),
        interest_by_region: unavailablePayload(reason),
        related_queries: unavailablePayload(reason),
        related_topics: unavailablePayload(reason),
      });
    }
  } catch (err) {
    next(err);
  }
});

trendsRouter.post('/compare', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = compareSchema.parse(req.body);
    const seen = new Set<string>();
    const uniqueKeywords: string[] = [];
    for (const kw of body.keywords) {
      const trimmed = kw.trim();
      const lower = trimmed.toLowerCase();
      if (trimmed && !seen.has(lower)) {
        seen.add(lower);
        uniqueKeywords.push(trimmed);
      }
    }
    const normalizedBody = { ...body, keywords: uniqueKeywords };
    try {
      const result = await trendsClient.compareKeywords(normalizedBody);

      if (req.supabase && req.user) {
        await req.supabase.from('keyword_comparisons').insert({
          user_id: req.user.id,
          keywords: uniqueKeywords,
          timeframe: body.timeframe,
          geo: body.geo,
          search_type: body.gprop,
          comparison_payload: result,
        });
      }

      res.json(result);
    } catch (err) {
      const reason = describeTrendsError(err);
      res.json({
        keywords: body.keywords,
        timeframe: body.timeframe,
        geo: body.geo,
        cat: body.cat,
        gprop: body.gprop,
        interest_over_time: unavailablePayload(reason),
        interest_by_region: unavailablePayload(reason),
      });
    }
  } catch (err) {
    next(err);
  }
});
