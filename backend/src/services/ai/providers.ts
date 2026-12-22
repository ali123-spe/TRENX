import { env } from '../../config/env.js';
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

function buildDiscoveryPrompt(input: DiscoveryInput): string {
  return [
    'You are TRENX SEO Intelligence Engine.',
    `Analyze the following ${input.sourceType} input for target country "${input.country}", language "${input.language}"${input.industry ? `, industry "${input.industry}"` : ''}.`,
    '1. Identify the main_topic of the input.',
    '2. Identify 3-5 missing_opportunities (keyword opportunities missing from the content or adjacent to the seed).',
    '3. Identify 3-5 content_gaps (subtopics or questions not adequately covered).',
    '4. Generate high-relevance SEO keywords strictly grounded in the submitted input across ALL 5 categories: primary, secondary, long_tail, related, question.',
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
    '      "relevance_score": number (0-100),',
    '      "rationale": "short explanation of why this keyword fits the input"',
    '    }',
    '  ]',
    '}',
    'Aim for 15-25 distinct, non-repetitive keywords.',
    '',
    'INPUT:',
    input.content.slice(0, 12000),
  ].join('\n');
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

function extractJsonObject(raw: string): unknown {
  const cleaned = raw.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  return JSON.parse(cleaned);
}

class OpenAICompatibleProvider implements AIProvider {
  readonly providerName = 'openai';
  readonly modelName: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(apiKey: string, modelName: string, baseUrl?: string) {
    this.apiKey = apiKey;
    this.modelName = modelName;
    this.baseUrl = (baseUrl || 'https://api.openai.com/v1').replace(/\/$/, '');
  }

  private async completeJson(prompt: string): Promise<unknown> {
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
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
    });

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new AppError(
          `AI provider authentication failed (HTTP ${res.status}). Verify AI_API_KEY in backend/.env.`,
          502
        );
      }
      if (res.status === 429) {
        throw new AppError('AI provider rate limit or quota exceeded (HTTP 429).', 429);
      }
      throw new AppError(`AI provider request failed (HTTP ${res.status}).`, 502);
    }
    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) throw new AppError('Empty AI provider response.', 502);
    return extractJsonObject(content);
  }

  async discoverKeywords(input: DiscoveryInput): Promise<KeywordDiscoveryOutput> {
    const json = await this.completeJson(buildDiscoveryPrompt(input));
    return KeywordDiscoverySchema.parse(json);
  }

  async generateSeoInsights(input: InsightsInput): Promise<SeoInsightsOutput> {
    const json = await this.completeJson(buildInsightsPrompt(input));
    return SeoInsightsSchema.parse(json);
  }
}

class GeminiProvider implements AIProvider {
  readonly providerName = 'gemini';
  readonly modelName: string;
  private readonly apiKey: string;

  constructor(apiKey: string, modelName: string) {
    this.apiKey = apiKey;
    this.modelName = modelName;
  }

  private async completeJson(prompt: string): Promise<unknown> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.modelName)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    });
    if (!res.ok) {
      throw new AppError(`Gemini provider request failed (${res.status}).`, 502);
    }
    const payload = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new AppError('Empty Gemini response.', 502);
    return extractJsonObject(text);
  }

  async discoverKeywords(input: DiscoveryInput): Promise<KeywordDiscoveryOutput> {
    const json = await this.completeJson(buildDiscoveryPrompt(input));
    return KeywordDiscoverySchema.parse(json);
  }

  async generateSeoInsights(input: InsightsInput): Promise<SeoInsightsOutput> {
    const json = await this.completeJson(buildInsightsPrompt(input));
    return SeoInsightsSchema.parse(json);
  }
}

class AnthropicProvider implements AIProvider {
  readonly providerName = 'anthropic';
  readonly modelName: string;
  private readonly apiKey: string;

  constructor(apiKey: string, modelName: string) {
    this.apiKey = apiKey;
    this.modelName = modelName;
  }

  private async completeJson(prompt: string): Promise<unknown> {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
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
    });
    if (!res.ok) {
      throw new AppError(`Anthropic provider request failed (${res.status}).`, 502);
    }
    const payload = (await res.json()) as {
      content?: Array<{ text?: string }>;
    };
    const text = payload.content?.[0]?.text;
    if (!text) throw new AppError('Empty Anthropic response.', 502);
    return extractJsonObject(text);
  }

  async discoverKeywords(input: DiscoveryInput): Promise<KeywordDiscoveryOutput> {
    const json = await this.completeJson(buildDiscoveryPrompt(input));
    return KeywordDiscoverySchema.parse(json);
  }

  async generateSeoInsights(input: InsightsInput): Promise<SeoInsightsOutput> {
    const json = await this.completeJson(buildInsightsPrompt(input));
    return SeoInsightsSchema.parse(json);
  }
}

export function createAIProvider(): AIProvider {
  if (!env.AI_API_KEY || env.AI_API_KEY.includes('your-ai-provider-api-key')) {
    throw new AppError(
      'AI provider is not configured. Set AI_PROVIDER and AI_API_KEY in backend environment variables.',
      503
    );
  }

  switch (env.AI_PROVIDER) {
    case 'gemini':
      return new GeminiProvider(env.AI_API_KEY, env.AI_MODEL || 'gemini-2.0-flash');
    case 'anthropic':
      return new AnthropicProvider(env.AI_API_KEY, env.AI_MODEL || 'claude-3-5-sonnet-latest');
    case 'openai':
    default:
      return new OpenAICompatibleProvider(env.AI_API_KEY, env.AI_MODEL, env.AI_BASE_URL);
  }
}
