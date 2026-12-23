import { z } from 'zod';

export const KeywordItemSchema = z.object({
  keyword: z.string().min(1),
  category: z.enum(['primary', 'secondary', 'long_tail', 'related', 'question']),
  intent: z.enum(['informational', 'commercial', 'transactional', 'navigational']),
  relevance_score: z.number().min(0).max(100),
  rationale: z.string().min(1),
});

export const KeywordDiscoverySchema = z.object({
  main_topic: z.string().optional().default(''),
  missing_opportunities: z.array(z.string()).optional().default([]),
  content_gaps: z.array(z.string()).optional().default([]),
  keywords: z.array(KeywordItemSchema).min(1),
});

export const SeoInsightsSchema = z.object({
  primary_focus_keyword: z.string().min(1),
  secondary_keywords: z.array(z.string()).default([]),
  search_intent: z.enum(['informational', 'commercial', 'transactional', 'navigational']),
  keyword_relevance_summary: z.string().min(1),
  content_gaps: z.array(z.string()).default([]),
  seo_title_suggestions: z.array(z.string()).default([]),
  meta_description_suggestions: z.array(z.string()).default([]),
  heading_recommendations: z
    .array(
      z.object({
        level: z.enum(['H1', 'H2', 'H3']),
        text: z.string(),
      })
    )
    .default([]),
  faq_suggestions: z
    .array(
      z.object({
        question: z.string(),
        answer_outline: z.string(),
      })
    )
    .default([]),
});

export type KeywordItem = z.infer<typeof KeywordItemSchema>;
export type KeywordDiscoveryOutput = z.infer<typeof KeywordDiscoverySchema>;
export type SeoInsightsOutput = z.infer<typeof SeoInsightsSchema>;

export interface DiscoveryInput {
  sourceType: 'article' | 'topic' | 'seed_keyword' | 'url';
  content: string;
  country: string;
  language: string;
  industry?: string;
  industryProfile?: {
    id: string;
    name: string;
    focusAreas: string[];
    targetAudience: string;
    prioritizeB2BIntent: boolean;
    excludedThemes: string[];
  };
}

export interface InsightsInput {
  content: string;
  targetKeyword?: string;
  country: string;
  language: string;
  industry?: string;
}

export interface AIProvider {
  readonly providerName: string;
  readonly modelName: string;
  discoverKeywords(input: DiscoveryInput): Promise<KeywordDiscoveryOutput>;
  generateSeoInsights(input: InsightsInput): Promise<SeoInsightsOutput>;
}

export type SearchIntent = SeoInsightsOutput['search_intent'];
