import { AIProviderName, AIProviderNameSchema, env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  AIProvider,
  DiscoveryInput,
  InsightsInput,
  KeywordDiscoveryOutput,
  KeywordDiscoverySchema,
  SeoInsightsOutput,
  SeoInsightsSchema,
} from './types.js';

export type AIErrorKind =
  | 'insufficient_quota'
  | 'rate_limit_exceeded'
  | 'server_error'
  | 'timeout'
  | 'auth_error'
  | 'malformed_response'
  | 'bad_request';

export class AIProviderCallError extends AppError {
  readonly providerName: string;
  readonly errorKind: AIErrorKind;
  readonly retryable: boolean;
  readonly fallbackEligible: boolean;

  constructor(
    providerName: string,
    errorKind: AIErrorKind,
    message: string,
    statusCode: number,
    options: { retryable: boolean; fallbackEligible: boolean }
  ) {
    super(message, statusCode);
    this.providerName = providerName;
    this.errorKind = errorKind;
    this.retryable = options.retryable;
    this.fallbackEligible = options.fallbackEligible;
  }
}

export interface ProviderRuntimeEntry {
  name: AIProviderName;
  apiKey: string;
  model: string;
  baseUrl?: string;
}

export interface MultiProviderConfig {
  primary: AIProviderName;
  fallbacks: AIProviderName[];
  timeoutMs: number;
  maxRetries: number;
  backoffBaseMs?: number;
  providers: Record<AIProviderName, ProviderRuntimeEntry>;
}

const DEFAULT_MODELS: Record<AIProviderName, string> = {
  openai: 'gpt-4o-mini',
  groq: 'llama-3.3-70b-versatile',
  gemini: 'gemini-2.0-flash',
  anthropic: 'claude-3-5-sonnet-latest',
};

const PLACEHOLDER_KEYS = ['your-ai-provider-api-key', 'your-groq-api-key', 'change-me'];

function isKeyConfigured(key?: string): boolean {
  if (!key) return false;
  const trimmed = key.trim();
  if (!trimmed) return false;
  return !PLACEHOLDER_KEYS.some((p) => trimmed.includes(p));
}

function buildDiscoveryPrompt(input: DiscoveryInput): string {
  const profile = input.industryProfile;
  const industryLabel = profile?.name || input.industry || 'General';
  const focusList = profile?.focusAreas?.length
    ? `Focus areas: ${profile.focusAreas.join(', ')}.`
    : '';
  const audienceLine = profile?.targetAudience
    ? `Target audience: ${profile.targetAudience}.`
    : '';
  const b2bLine = profile?.prioritizeB2BIntent
    ? 'Prioritize B2B industrial/enterprise search intent (commercial, transactional, and technical informational queries) over consumer queries.'
    : '';
  const excludeLine = profile?.excludedThemes?.length
    ? `Filter out irrelevant themes such as: ${profile.excludedThemes.join(', ')}.`
    : '';

  return [
    'You are TRENX SEO Intelligence Engine.',
    `Analyze the following ${input.sourceType} input for target country "${input.country}", language "${input.language}", industry "${industryLabel}".`,
    focusList,
    audienceLine,
    b2bLine,
    excludeLine,
    '1. Identify the main_topic of the input.',
    '2. Identify 3-5 missing_opportunities (keyword opportunities missing from the content or adjacent to the seed).',
    '3. Identify 3-5 content_gaps (subtopics or questions not adequately covered).',
    '4. Generate 15-25 distinct, industry-relevant SEO keywords strictly grounded in the submitted input across ALL 5 categories.',
    'STRICT FIELD RULES:',
    '- "category" MUST be lowercase and strictly one of: "primary", "secondary", "long_tail", "related", "question" (do NOT use domain labels like "Technology" or "Hardware").',
    '- "intent" MUST be lowercase and strictly one of: "informational", "commercial", "transactional", "navigational".',
    '- "relevance_score" MUST be an integer from 0 to 100 (NOT 0.0-1.0).',
    '- "rationale" MUST briefly explain why the keyword is relevant to the input and the target industry.',
    'Return ONLY valid JSON matching this exact structure:',
    '{',
    '  "main_topic": "string",',
    '  "missing_opportunities": ["string"],',
    '  "content_gaps": ["string"],',
    '  "keywords": [',
    '    {',
    '      "keyword": "string",',
    '      "category": "primary" | "secondary" | "long_tail" | "related" | "question",',
    '      "intent": "informational" | "commercial" | "transactional" | "navigational",',
    '      "relevance_score": 85,',
    '      "rationale": "why this keyword fits the content and industry"',
    '    }',
    '  ]',
    '}',
    '',
    'INPUT:',
    input.content.slice(0, 12000),
  ]
    .filter(Boolean)
    .join('\n');
}

function buildInsightsPrompt(input: InsightsInput): string {
  return [
    'You are TRENX SEO Intelligence Engine.',
    `Analyze the following content for target country "${input.country}", language "${input.language}"${input.industry ? `, industry "${input.industry}"` : ''}${input.targetKeyword ? `, target keyword "${input.targetKeyword}"` : ''}.`,
    'Return ONLY valid JSON matching this exact structure:',
    '{',
    '  "primary_focus_keyword": "string",',
    '  "secondary_keywords": ["string"],',
    '  "search_intent": "informational" | "commercial" | "transactional" | "navigational",',
    '  "keyword_relevance_summary": "string",',
    '  "content_gaps": ["string"],',
    '  "seo_title_suggestions": ["string"],',
    '  "meta_description_suggestions": ["string"],',
    '  "heading_recommendations": [{ "level": "H1" | "H2" | "H3", "text": "string" }],',
    '  "faq_suggestions": [{ "question": "string", "answer_outline": "string" }]',
    '}',
    '',
    'CONTENT:',
    input.content.slice(0, 12000),
  ].join('\n');
}

function extractJsonObject(providerName: string, raw: string): unknown {
  const cleaned = raw.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      } catch {
        // fall through to error
      }
    }
    throw new AIProviderCallError(
      providerName,
      'malformed_response',
      `${providerName} returned malformed JSON.`,
      502,
      { retryable: false, fallbackEligible: true }
    );
  }
}

function normalizeCategory(
  rawCat: unknown,
  keywordText: string
): 'primary' | 'secondary' | 'long_tail' | 'related' | 'question' {
  const norm = typeof rawCat === 'string' ? rawCat.trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  if (norm === 'primary' || norm === 'main' || norm === 'head' || norm === 'core') return 'primary';
  if (norm === 'secondary' || norm === 'supporting') return 'secondary';
  if (norm === 'long_tail' || norm === 'longtail') return 'long_tail';
  if (norm === 'question' || norm === 'questions' || norm === 'faq') return 'question';
  if (norm === 'related' || norm === 'semantic') return 'related';

  const kwLower = keywordText.trim().toLowerCase();
  if (/^(how|what|why|when|where|which|who|can|is|are|does|do)\b/.test(kwLower) || kwLower.endsWith('?')) {
    return 'question';
  }
  if (kwLower.split(/\s+/).length >= 4) {
    return 'long_tail';
  }
  return 'related';
}

function normalizeIntent(
  rawIntent: unknown
): 'informational' | 'commercial' | 'transactional' | 'navigational' {
  const norm = typeof rawIntent === 'string' ? rawIntent.trim().toLowerCase() : '';
  if (norm === 'informational' || norm === 'info') return 'informational';
  if (norm === 'commercial' || norm === 'commercial_investigation') return 'commercial';
  if (norm === 'transactional' || norm === 'buying') return 'transactional';
  if (norm === 'navigational' || norm === 'brand') return 'navigational';
  return 'informational';
}

function normalizeRelevanceScore(rawScore: unknown): number {
  let num = typeof rawScore === 'number' ? rawScore : Number(String(rawScore ?? '').replace('%', '').trim());
  if (!Number.isFinite(num)) return 75;
  if (num > 0 && num <= 1) num = num * 100;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function toStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean);
}

/**
 * Normalizes minor structural/casing/scale variations from LLM providers (e.g., Groq returning
 * 0-1 floats, Title-Case intents, or domain category labels) while strictly rejecting invalid payloads.
 */
export function normalizeDiscoveryPayload(raw: unknown): KeywordDiscoveryOutput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Discovery payload must be a JSON object.');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.keywords) || obj.keywords.length === 0) {
    throw new Error('Discovery payload must contain a non-empty keywords array.');
  }

  const normalizedKeywords = obj.keywords.map((item) => {
    if (!item || typeof item !== 'object') {
      throw new Error('Keyword item must be an object.');
    }
    const k = item as Record<string, unknown>;
    const keyword = typeof k.keyword === 'string' ? k.keyword.trim() : '';
    if (!keyword) {
      throw new Error('Keyword item is missing a non-empty "keyword" string.');
    }
    const rationale =
      typeof k.rationale === 'string' && k.rationale.trim()
        ? k.rationale.trim()
        : 'Relevant to submitted content and industry profile.';

    return {
      keyword,
      category: normalizeCategory(k.category ?? k.type, keyword),
      intent: normalizeIntent(k.intent ?? k.search_intent),
      relevance_score: normalizeRelevanceScore(k.relevance_score ?? k.relevance ?? k.score),
      rationale,
    };
  });

  return KeywordDiscoverySchema.parse({
    main_topic: typeof obj.main_topic === 'string' ? obj.main_topic.trim() : '',
    missing_opportunities: toStringArray(obj.missing_opportunities),
    content_gaps: toStringArray(obj.content_gaps),
    keywords: normalizedKeywords,
  });
}

export function normalizeInsightsPayload(raw: unknown): SeoInsightsOutput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Insights payload must be a JSON object.');
  }
  const obj = raw as Record<string, unknown>;
  const primary =
    typeof obj.primary_focus_keyword === 'string' ? obj.primary_focus_keyword.trim() : '';
  const summary =
    typeof obj.keyword_relevance_summary === 'string'
      ? obj.keyword_relevance_summary.trim()
      : '';

  if (!primary || !summary) {
    throw new Error('Insights payload missing primary_focus_keyword or keyword_relevance_summary.');
  }

  const headings = Array.isArray(obj.heading_recommendations)
    ? obj.heading_recommendations
        .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === 'object'))
        .map((h) => {
          const lvl = String(h.level ?? 'H2').toUpperCase();
          const level: 'H1' | 'H2' | 'H3' =
            lvl === 'H1' || lvl === 'H2' || lvl === 'H3' ? lvl : 'H2';
          return { level, text: String(h.text ?? '').trim() };
        })
        .filter((h) => Boolean(h.text))
    : [];

  const faqs = Array.isArray(obj.faq_suggestions)
    ? obj.faq_suggestions
        .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
        .map((f) => ({
          question: String(f.question ?? '').trim(),
          answer_outline: String(f.answer_outline ?? '').trim(),
        }))
        .filter((f) => Boolean(f.question))
    : [];

  return SeoInsightsSchema.parse({
    primary_focus_keyword: primary,
    secondary_keywords: toStringArray(obj.secondary_keywords),
    search_intent: normalizeIntent(obj.search_intent),
    keyword_relevance_summary: summary,
    content_gaps: toStringArray(obj.content_gaps),
    seo_title_suggestions: toStringArray(obj.seo_title_suggestions),
    meta_description_suggestions: toStringArray(obj.meta_description_suggestions),
    heading_recommendations: headings,
    faq_suggestions: faqs,
  });
}

async function classifyHttpError(providerName: string, res: Response): Promise<AIProviderCallError> {
  const rawBody = await res.text().catch(() => '');
  const lower = rawBody.toLowerCase();

  if (res.status === 401 || res.status === 403) {
    return new AIProviderCallError(
      providerName,
      'auth_error',
      `${providerName} authentication failed (HTTP ${res.status}).`,
      502,
      { retryable: false, fallbackEligible: true }
    );
  }

  if (res.status === 429) {
    const isQuotaExhausted =
      lower.includes('insufficient_quota') ||
      lower.includes('credit_balance_exhausted') ||
      lower.includes('exceeded your current quota') ||
      lower.includes('billing');

    if (isQuotaExhausted) {
      return new AIProviderCallError(
        providerName,
        'insufficient_quota',
        `${providerName} quota/credits exhausted (HTTP 429).`,
        429,
        { retryable: false, fallbackEligible: true }
      );
    }

    return new AIProviderCallError(
      providerName,
      'rate_limit_exceeded',
      `${providerName} rate limit exceeded (HTTP 429).`,
      429,
      { retryable: true, fallbackEligible: true }
    );
  }

  if (res.status >= 500) {
    return new AIProviderCallError(
      providerName,
      'server_error',
      `${providerName} upstream server error (HTTP ${res.status}).`,
      502,
      { retryable: true, fallbackEligible: true }
    );
  }

  let upstreamDetail = '';
  try {
    const parsed = JSON.parse(rawBody) as { error?: { message?: string; code?: string } };
    if (parsed?.error?.code || parsed?.error?.message) {
      upstreamDetail = [parsed.error.code, parsed.error.message].filter(Boolean).join(': ').slice(0, 200);
    }
  } catch {
    // ignore non-JSON error body
  }

  return new AIProviderCallError(
    providerName,
    'bad_request',
    upstreamDetail
      ? `${providerName} request failed (HTTP ${res.status}): ${upstreamDetail}`
      : `${providerName} request failed (HTTP ${res.status}).`,
    502,
    { retryable: false, fallbackEligible: true }
  );
}

async function fetchWithTimeout(
  providerName: string,
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new AIProviderCallError(
        providerName,
        'timeout',
        `${providerName} request timed out after ${timeoutMs}ms.`,
        504,
        { retryable: true, fallbackEligible: true }
      );
    }
    throw new AIProviderCallError(
      providerName,
      'server_error',
      `${providerName} network error: ${err instanceof Error ? err.message : 'unknown error'}`,
      502,
      { retryable: true, fallbackEligible: true }
    );
  } finally {
    clearTimeout(timer);
  }
}

async function runWithTransientRetries<T>(
  fn: () => Promise<T>,
  maxRetries: number,
  backoffBaseMs: number
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (!(err instanceof AIProviderCallError) || !err.retryable || attempt >= maxRetries) {
        throw err;
      }
      attempt += 1;
      const delay = backoffBaseMs * 2 ** (attempt - 1);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
}

class OpenAICompatibleProvider implements AIProvider {
  readonly providerName: string;
  readonly modelName: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly backoffBaseMs: number;

  constructor(
    providerName: string,
    apiKey: string,
    modelName: string,
    baseUrl: string,
    timeoutMs: number,
    maxRetries: number,
    backoffBaseMs: number
  ) {
    this.providerName = providerName;
    this.apiKey = apiKey;
    this.modelName = modelName;
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.timeoutMs = timeoutMs;
    this.maxRetries = maxRetries;
    this.backoffBaseMs = backoffBaseMs;
  }

  private async completeJson(prompt: string): Promise<unknown> {
    return runWithTransientRetries(
      async () => {
        const res = await fetchWithTimeout(
          this.providerName,
          `${this.baseUrl}/chat/completions`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${this.apiKey}`,
            },
            body: JSON.stringify({
              model: this.modelName,
              temperature: 0.2,
              response_format: { type: 'json_object' },
              messages: [
                { role: 'system', content: 'You output strict JSON only.' },
                { role: 'user', content: prompt },
              ],
            }),
          },
          this.timeoutMs
        );

        if (!res.ok) {
          throw await classifyHttpError(this.providerName, res);
        }

        const payload = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = payload.choices?.[0]?.message?.content;
        if (!content) {
          throw new AIProviderCallError(
            this.providerName,
            'malformed_response',
            `Empty ${this.providerName} response.`,
            502,
            { retryable: false, fallbackEligible: true }
          );
        }
        return extractJsonObject(this.providerName, content);
      },
      this.maxRetries,
      this.backoffBaseMs
    );
  }

  async discoverKeywords(input: DiscoveryInput): Promise<KeywordDiscoveryOutput> {
    const json = await this.completeJson(buildDiscoveryPrompt(input));
    try {
      return normalizeDiscoveryPayload(json);
    } catch {
      throw new AIProviderCallError(
        this.providerName,
        'malformed_response',
        `${this.providerName} response failed TRENX keyword schema validation.`,
        502,
        { retryable: false, fallbackEligible: true }
      );
    }
  }

  async generateSeoInsights(input: InsightsInput): Promise<SeoInsightsOutput> {
    const json = await this.completeJson(buildInsightsPrompt(input));
    try {
      return normalizeInsightsPayload(json);
    } catch {
      throw new AIProviderCallError(
        this.providerName,
        'malformed_response',
        `${this.providerName} response failed TRENX insights schema validation.`,
        502,
        { retryable: false, fallbackEligible: true }
      );
    }
  }
}

class GeminiProvider implements AIProvider {
  readonly providerName = 'gemini';
  readonly modelName: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly backoffBaseMs: number;

  constructor(
    apiKey: string,
    modelName: string,
    timeoutMs: number,
    maxRetries: number,
    backoffBaseMs: number
  ) {
    this.apiKey = apiKey;
    this.modelName = modelName;
    this.timeoutMs = timeoutMs;
    this.maxRetries = maxRetries;
    this.backoffBaseMs = backoffBaseMs;
  }

  private async completeJson(prompt: string): Promise<unknown> {
    return runWithTransientRetries(
      async () => {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.modelName)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
        const res = await fetchWithTimeout(
          this.providerName,
          url,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.2,
                responseMimeType: 'application/json',
              },
            }),
          },
          this.timeoutMs
        );
        if (!res.ok) {
          throw await classifyHttpError(this.providerName, res);
        }
        const payload = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) {
          throw new AIProviderCallError(
            this.providerName,
            'malformed_response',
            'Empty Gemini response.',
            502,
            { retryable: false, fallbackEligible: true }
          );
        }
        return extractJsonObject(this.providerName, text);
      },
      this.maxRetries,
      this.backoffBaseMs
    );
  }

  async discoverKeywords(input: DiscoveryInput): Promise<KeywordDiscoveryOutput> {
    const json = await this.completeJson(buildDiscoveryPrompt(input));
    try {
      return normalizeDiscoveryPayload(json);
    } catch {
      throw new AIProviderCallError(
        this.providerName,
        'malformed_response',
        'Gemini response failed TRENX keyword schema validation.',
        502,
        { retryable: false, fallbackEligible: true }
      );
    }
  }

  async generateSeoInsights(input: InsightsInput): Promise<SeoInsightsOutput> {
    const json = await this.completeJson(buildInsightsPrompt(input));
    const parsed = SeoInsightsSchema.safeParse(json);
    if (!parsed.success) {
      throw new AIProviderCallError(
        this.providerName,
        'malformed_response',
        'Gemini response failed TRENX insights schema validation.',
        502,
        { retryable: false, fallbackEligible: true }
      );
    }
    return parsed.data;
  }
}

class AnthropicProvider implements AIProvider {
  readonly providerName = 'anthropic';
  readonly modelName: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly backoffBaseMs: number;

  constructor(
    apiKey: string,
    modelName: string,
    timeoutMs: number,
    maxRetries: number,
    backoffBaseMs: number
  ) {
    this.apiKey = apiKey;
    this.modelName = modelName;
    this.timeoutMs = timeoutMs;
    this.maxRetries = maxRetries;
    this.backoffBaseMs = backoffBaseMs;
  }

  private async completeJson(prompt: string): Promise<unknown> {
    return runWithTransientRetries(
      async () => {
        const res = await fetchWithTimeout(
          this.providerName,
          'https://api.anthropic.com/v1/messages',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': this.apiKey,
              'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({
              model: this.modelName,
              max_tokens: 4096,
              temperature: 0.2,
              messages: [{ role: 'user', content: prompt }],
            }),
          },
          this.timeoutMs
        );
        if (!res.ok) {
          throw await classifyHttpError(this.providerName, res);
        }
        const payload = (await res.json()) as {
          content?: Array<{ text?: string }>;
        };
        const text = payload.content?.[0]?.text;
        if (!text) {
          throw new AIProviderCallError(
            this.providerName,
            'malformed_response',
            'Empty Anthropic response.',
            502,
            { retryable: false, fallbackEligible: true }
          );
        }
        return extractJsonObject(this.providerName, text);
      },
      this.maxRetries,
      this.backoffBaseMs
    );
  }

  async discoverKeywords(input: DiscoveryInput): Promise<KeywordDiscoveryOutput> {
    const json = await this.completeJson(buildDiscoveryPrompt(input));
    try {
      return normalizeDiscoveryPayload(json);
    } catch {
      throw new AIProviderCallError(
        this.providerName,
        'malformed_response',
        'Anthropic response failed TRENX keyword schema validation.',
        502,
        { retryable: false, fallbackEligible: true }
      );
    }
  }

  async generateSeoInsights(input: InsightsInput): Promise<SeoInsightsOutput> {
    const json = await this.completeJson(buildInsightsPrompt(input));
    const parsed = SeoInsightsSchema.safeParse(json);
    if (!parsed.success) {
      throw new AIProviderCallError(
        this.providerName,
        'malformed_response',
        'Anthropic response failed TRENX insights schema validation.',
        502,
        { retryable: false, fallbackEligible: true }
      );
    }
    return parsed.data;
  }
}

export class MultiProviderAI implements AIProvider {
  private readonly chain: AIProvider[];
  private activeProvider: AIProvider;

  constructor(chain: AIProvider[]) {
    if (chain.length === 0) {
      throw new AppError('No configured AI providers available.', 503);
    }
    this.chain = chain;
    this.activeProvider = chain[0];
  }

  get providerName(): string {
    return this.activeProvider.providerName;
  }

  get modelName(): string {
    return this.activeProvider.modelName;
  }

  private async executeWithFallback<T>(op: (provider: AIProvider) => Promise<T>): Promise<T> {
    const errors: Array<{ provider: string; reason: string; statusCode: number }> = [];

    for (const provider of this.chain) {
      try {
        const result = await op(provider);
        this.activeProvider = provider;
        return result;
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Unknown provider error';
        const statusCode = err instanceof AppError ? err.statusCode : 502;
        errors.push({ provider: provider.providerName, reason, statusCode });
        logger.warn('AI provider attempt failed; checking fallback', {
          provider: provider.providerName,
          statusCode,
          reason,
        });
        if (err instanceof AIProviderCallError && !err.fallbackEligible) {
          throw err;
        }
      }
    }

    const summary = errors.map((e) => `${e.provider}: ${e.reason}`).join(' | ');
    const finalStatus = errors[errors.length - 1]?.statusCode ?? 502;
    throw new AppError(`All configured AI providers failed. ${summary}`, finalStatus);
  }

  discoverKeywords(input: DiscoveryInput): Promise<KeywordDiscoveryOutput> {
    return this.executeWithFallback((provider) => provider.discoverKeywords(input));
  }

  generateSeoInsights(input: InsightsInput): Promise<SeoInsightsOutput> {
    return this.executeWithFallback((provider) => provider.generateSeoInsights(input));
  }
}

function instantiateSingleProvider(
  entry: ProviderRuntimeEntry,
  timeoutMs: number,
  maxRetries: number,
  backoffBaseMs: number
): AIProvider {
  switch (entry.name) {
    case 'groq':
      return new OpenAICompatibleProvider(
        'groq',
        entry.apiKey,
        entry.model || DEFAULT_MODELS.groq,
        entry.baseUrl || 'https://api.groq.com/openai/v1',
        timeoutMs,
        maxRetries,
        backoffBaseMs
      );
    case 'gemini':
      return new GeminiProvider(
        entry.apiKey,
        entry.model || DEFAULT_MODELS.gemini,
        timeoutMs,
        maxRetries,
        backoffBaseMs
      );
    case 'anthropic':
      return new AnthropicProvider(
        entry.apiKey,
        entry.model || DEFAULT_MODELS.anthropic,
        timeoutMs,
        maxRetries,
        backoffBaseMs
      );
    case 'openai':
    default:
      return new OpenAICompatibleProvider(
        'openai',
        entry.apiKey,
        entry.model || DEFAULT_MODELS.openai,
        entry.baseUrl || 'https://api.openai.com/v1',
        timeoutMs,
        maxRetries,
        backoffBaseMs
      );
  }
}

export function getRuntimeMultiProviderConfig(): MultiProviderConfig {
  const primary = env.AI_PROVIDER;
  const fallbackRaw = env.AI_FALLBACK_PROVIDERS
    ? env.AI_FALLBACK_PROVIDERS.split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    : [];

  const fallbacks: AIProviderName[] = [];
  for (const candidate of fallbackRaw) {
    const parsed = AIProviderNameSchema.safeParse(candidate);
    if (parsed.success && parsed.data !== primary && !fallbacks.includes(parsed.data)) {
      fallbacks.push(parsed.data);
    }
  }

  return {
    primary,
    fallbacks,
    timeoutMs: env.AI_TIMEOUT_MS,
    maxRetries: env.AI_MAX_RETRIES,
    backoffBaseMs: 500,
    providers: {
      openai: {
        name: 'openai',
        apiKey: env.OPENAI_API_KEY || (primary === 'openai' ? env.AI_API_KEY : ''),
        model: env.OPENAI_MODEL || (primary === 'openai' ? env.AI_MODEL : DEFAULT_MODELS.openai),
        baseUrl: env.OPENAI_BASE_URL || (primary === 'openai' ? env.AI_BASE_URL : ''),
      },
      groq: {
        name: 'groq',
        apiKey: env.GROQ_API_KEY || (primary === 'groq' ? env.AI_API_KEY : ''),
        model: env.GROQ_MODEL || (primary === 'groq' ? env.AI_MODEL : DEFAULT_MODELS.groq),
        baseUrl: 'https://api.groq.com/openai/v1',
      },
      gemini: {
        name: 'gemini',
        apiKey: env.GEMINI_API_KEY || (primary === 'gemini' ? env.AI_API_KEY : ''),
        model: env.GEMINI_MODEL || (primary === 'gemini' ? env.AI_MODEL : DEFAULT_MODELS.gemini),
      },
      anthropic: {
        name: 'anthropic',
        apiKey: env.ANTHROPIC_API_KEY || (primary === 'anthropic' ? env.AI_API_KEY : ''),
        model:
          env.ANTHROPIC_MODEL || (primary === 'anthropic' ? env.AI_MODEL : DEFAULT_MODELS.anthropic),
      },
    },
  };
}

export function buildAIProviderFromConfig(config: MultiProviderConfig): AIProvider {
  const orderedNames: AIProviderName[] = [config.primary, ...config.fallbacks];
  const chain: AIProvider[] = [];

  for (const name of orderedNames) {
    const entry = config.providers[name];
    if (entry && isKeyConfigured(entry.apiKey)) {
      chain.push(
        instantiateSingleProvider(
          entry,
          config.timeoutMs,
          config.maxRetries,
          config.backoffBaseMs ?? 500
        )
      );
    }
  }

  if (chain.length === 0) {
    throw new AppError(
      'AI provider is not configured. Set AI_PROVIDER and provider API keys in backend/.env.',
      503
    );
  }

  return new MultiProviderAI(chain);
}

export function createAIProvider(): AIProvider {
  return buildAIProviderFromConfig(getRuntimeMultiProviderConfig());
}

export function getAIProvidersHealth() {
  const cfg = getRuntimeMultiProviderConfig();
  const providerStatus = (Object.keys(cfg.providers) as AIProviderName[]).map((name) => ({
    provider: name,
    configured: isKeyConfigured(cfg.providers[name].apiKey),
    model: cfg.providers[name].model,
    role:
      name === cfg.primary
        ? 'primary'
        : cfg.fallbacks.includes(name)
        ? 'fallback'
        : 'standby',
  }));

  return {
    primary: cfg.primary,
    fallbacks: cfg.fallbacks,
    anyConfigured: providerStatus.some((p) => p.configured),
    providers: providerStatus,
  };
}
