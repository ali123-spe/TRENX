import { Router } from 'express';
import { z } from 'zod';
import {
  DEFAULT_INDUSTRY_PROFILES,
  resolveIndustryProfile,
} from '../config/industryProfiles.js';
import { AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { createAIProvider } from '../services/ai/providers.js';
import { extractTextFromUrl } from '../services/scraper/urlExtractor.js';

export const discoverRouter = Router();

const discoverSchema = z.object({
  sourceType: z.enum(['article', 'topic', 'seed_keyword', 'url']),
  content: z.string().min(2).max(50000),
  country: z.string().min(2).max(10).default('US'),
  language: z.string().min(2).max(10).default('en'),
  industry: z.string().max(120).optional(),
  industryProfileId: z.string().max(64).optional(),
  industryFocusAreas: z.array(z.string().max(100)).max(15).optional(),
  projectId: z.string().uuid().optional().nullable(),
});

discoverRouter.get('/profiles', (_req, res) => {
  res.json({ profiles: DEFAULT_INDUSTRY_PROFILES });
});

discoverRouter.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = discoverSchema.parse(req.body);

    let extractedTitle: string | null = null;
    let sourceUrl: string | null = null;
    let analysisText = body.content.trim();

    if (body.sourceType === 'url') {
      const extracted = await extractTextFromUrl(analysisText);
      extractedTitle = extracted.title;
      sourceUrl = extracted.finalUrl;
      analysisText = `Title: ${extracted.title}\n\n${extracted.text}`;
    }

    const industryProfile = resolveIndustryProfile(
      body.industryProfileId,
      body.industry,
      body.industryFocusAreas
    );

    const ai = createAIProvider();
    const result = await ai.discoverKeywords({
      sourceType: body.sourceType,
      content: analysisText,
      country: body.country,
      language: body.language,
      industry: industryProfile.name,
      industryProfile,
    });

    let persistedKeywords = result.keywords;
    let contentSourceId: string | null = null;

    if (req.supabase && req.user && body.projectId) {
      const { data: sourceRow, error: sourceErr } = await req.supabase
        .from('content_sources')
        .insert({
          user_id: req.user.id,
          project_id: body.projectId,
          source_type: body.sourceType,
          title: extractedTitle ?? analysisText.slice(0, 80),
          source_url: sourceUrl,
          raw_content: analysisText.slice(0, 20000),
          target_country: body.country,
          language: body.language,
          industry: industryProfile.name,
        })
        .select('id')
        .single();

      if (sourceErr) throw new AppError(sourceErr.message, 500);
      contentSourceId = sourceRow.id;

      const keywordRows = result.keywords.map((kw) => ({
        user_id: req.user!.id,
        project_id: body.projectId,
        content_source_id: contentSourceId,
        keyword: kw.keyword,
        category: kw.category,
        search_intent: kw.intent,
        relevance_score: kw.relevance_score,
        rationale: kw.rationale,
      }));

      const { data: inserted, error: kwErr } = await req.supabase
        .from('keywords')
        .insert(keywordRows)
        .select();

      if (!kwErr && inserted) {
        persistedKeywords = inserted.map((row) => ({
          id: row.id,
          keyword: row.keyword,
          category: row.category,
          intent: row.search_intent,
          relevance_score: Number(row.relevance_score),
          rationale: row.rationale ?? '',
          is_saved: row.is_saved,
          project_id: row.project_id,
          created_at: row.created_at,
        }));
      }

      await req.supabase.from('activity_logs').insert({
        user_id: req.user.id,
        project_id: body.projectId,
        action: 'keywords_discovered',
        entity_type: 'content_source',
        entity_id: contentSourceId,
        metadata: {
          source_type: body.sourceType,
          keyword_count: persistedKeywords.length,
        },
      });
    }

    res.json({
      source_origin: 'ai_generated',
      provider: ai.providerName,
      model: ai.modelName,
      generated_at: new Date().toISOString(),
      content_source_id: contentSourceId,
      extracted_title: extractedTitle,
      main_topic: result.main_topic,
      missing_opportunities: result.missing_opportunities,
      content_gaps: result.content_gaps,
      industry_profile: {
        id: industryProfile.id,
        name: industryProfile.name,
        focusAreas: industryProfile.focusAreas,
      },
      keywords: persistedKeywords,
    });
  } catch (err) {
    next(err);
  }
});
