import { Router } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest } from '../middleware/auth.js';
import { createAIProvider } from '../services/ai/providers.js';

export const insightsRouter = Router();

const insightsSchema = z.object({
  content: z.string().min(10).max(50000),
  targetKeyword: z.string().max(120).optional(),
  country: z.string().min(2).max(10).default('US'),
  language: z.string().min(2).max(10).default('en'),
  industry: z.string().max(100).optional(),
  projectId: z.string().uuid().optional().nullable(),
});

insightsRouter.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = insightsSchema.parse(req.body);
    const ai = createAIProvider();
    const insights = await ai.generateSeoInsights({
      content: body.content,
      targetKeyword: body.targetKeyword,
      country: body.country,
      language: body.language,
      industry: body.industry,
    });

    const payload = {
      source_origin: 'ai_generated' as const,
      provider: ai.providerName,
      model: ai.modelName,
      generated_at: new Date().toISOString(),
      ...insights,
    };

    if (req.supabase && req.user && body.projectId) {
      const { data: report } = await req.supabase
        .from('research_reports')
        .insert({
          user_id: req.user.id,
          project_id: body.projectId,
          title: `SEO Insights: ${insights.primary_focus_keyword}`,
          insights_payload: payload,
          ai_provider: ai.providerName,
          ai_model: ai.modelName,
        })
        .select('id')
        .single();

      await req.supabase.from('activity_logs').insert({
        user_id: req.user.id,
        project_id: body.projectId,
        action: 'insights_generated',
        entity_type: 'research_report',
        entity_id: report?.id ?? null,
        metadata: { focus_keyword: insights.primary_focus_keyword },
      });
    }

    res.json(payload);
  } catch (err) {
    next(err);
  }
});
