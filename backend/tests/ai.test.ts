import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAIProviderFromConfig,
  getAIProvidersHealth,
  MultiProviderConfig,
  normalizeDiscoveryPayload,
  normalizeInsightsPayload,
} from '../src/services/ai/providers.js';

const VALID_DISCOVERY_PAYLOAD = {
  main_topic: 'Technical SEO',
  missing_opportunities: ['core web vitals audit'],
  content_gaps: ['crawl budget optimization'],
  keywords: [
    {
      keyword: 'technical seo checklist',
      category: 'primary',
      intent: 'informational',
      relevance_score: 94,
      rationale: 'Core topic match',
    },
  ],
};

function makeConfig(overrides: Partial<MultiProviderConfig> = {}): MultiProviderConfig {
  return {
    primary: 'openai',
    fallbacks: ['groq', 'gemini'],
    timeoutMs: 200,
    maxRetries: 1,
    backoffBaseMs: 5,
    providers: {
      openai: { name: 'openai', apiKey: 'test-openai-key', model: 'gpt-4o-mini' },
      groq: {
        name: 'groq',
        apiKey: 'test-groq-key',
        model: 'llama-3.3-70b-versatile',
        baseUrl: 'https://api.groq.com/openai/v1',
      },
      gemini: { name: 'gemini', apiKey: 'test-gemini-key', model: 'gemini-2.0-flash' },
      anthropic: { name: 'anthropic', apiKey: '', model: 'claude-3-5-sonnet-latest' },
    },
    ...overrides,
  };
}

test('provider selection routes directly to configured primary provider (Groq)', async () => {
  const originalFetch = globalThis.fetch;
  const calledUrls: string[] = [];

  globalThis.fetch = (async (url: string | URL | Request) => {
    calledUrls.push(String(url));
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(VALID_DISCOVERY_PAYLOAD) } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const ai = buildAIProviderFromConfig(makeConfig({ primary: 'groq', fallbacks: ['openai'] }));
    const res = await ai.discoverKeywords({
      sourceType: 'seed_keyword',
      content: 'technical seo',
      country: 'US',
      language: 'en',
    });

    assert.equal(ai.providerName, 'groq');
    assert.equal(ai.modelName, 'llama-3.3-70b-versatile');
    assert.equal(res.keywords[0].keyword, 'technical seo checklist');
    assert.ok(calledUrls[0].startsWith('https://api.groq.com/openai/v1/chat/completions'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fallback triggers immediately on insufficient_quota without repeated retries', async () => {
  const originalFetch = globalThis.fetch;
  let openaiCalls = 0;
  let groqCalls = 0;

  globalThis.fetch = (async (url: string | URL | Request) => {
    const u = String(url);
    if (u.includes('api.openai.com')) {
      openaiCalls += 1;
      return new Response(
        JSON.stringify({
          error: {
            message: 'You have no credits remaining.',
            type: 'insufficient_quota',
            code: 'credit_balance_exhausted',
          },
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      );
    }
    groqCalls += 1;
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(VALID_DISCOVERY_PAYLOAD) } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const ai = buildAIProviderFromConfig(makeConfig({ maxRetries: 3 }));
    const res = await ai.discoverKeywords({
      sourceType: 'seed_keyword',
      content: 'technical seo',
      country: 'US',
      language: 'en',
    });

    assert.equal(openaiCalls, 1, 'insufficient_quota must not retry repeatedly');
    assert.equal(groqCalls, 1);
    assert.equal(ai.providerName, 'groq');
    assert.equal(res.keywords.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fallback triggers after provider timeout', async () => {
  const originalFetch = globalThis.fetch;
  let groqCalls = 0;

  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (u.includes('api.openai.com')) {
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    }
    groqCalls += 1;
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(VALID_DISCOVERY_PAYLOAD) } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const ai = buildAIProviderFromConfig(makeConfig({ timeoutMs: 30, maxRetries: 0 }));
    const res = await ai.discoverKeywords({
      sourceType: 'topic',
      content: 'technical seo',
      country: 'US',
      language: 'en',
    });

    assert.equal(groqCalls, 1);
    assert.equal(ai.providerName, 'groq');
    assert.equal(res.main_topic, 'Technical SEO');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fallback triggers on malformed provider JSON or invalid schema', async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (url: string | URL | Request) => {
    const u = String(url);
    if (u.includes('api.openai.com')) {
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: 'not-valid-json{{{' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(VALID_DISCOVERY_PAYLOAD) } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const ai = buildAIProviderFromConfig(makeConfig({ fallbacks: ['groq'] }));
    const res = await ai.discoverKeywords({
      sourceType: 'seed_keyword',
      content: 'technical seo',
      country: 'US',
      language: 'en',
    });
    assert.equal(ai.providerName, 'groq');
    assert.equal(res.keywords.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('all providers failing throws explicit error and never fabricates results', async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async () => {
    return new Response(JSON.stringify({ error: { message: 'Service unavailable' } }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const ai = buildAIProviderFromConfig(
      makeConfig({ fallbacks: ['groq'], maxRetries: 0 })
    );
    await assert.rejects(
      () =>
        ai.discoverKeywords({
          sourceType: 'seed_keyword',
          content: 'technical seo',
          country: 'US',
          language: 'en',
        }),
      /All configured AI providers failed/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('getAIProvidersHealth returns diagnostics without exposing API keys', () => {
  const health = getAIProvidersHealth();
  const serialized = JSON.stringify(health);
  assert.ok(Array.isArray(health.providers));
  assert.ok(health.providers.some((p) => p.provider === 'groq'));
  assert.ok(!serialized.includes('sk-'));
  assert.ok(!serialized.includes('gsk_'));
});

test('HTTP 404 model_not_found surfaces upstream detail and triggers fallback cleanly', async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (url: string | URL | Request) => {
    const u = String(url);
    if (u.includes('api.groq.com')) {
      return new Response(
        JSON.stringify({
          error: {
            message: 'The model `llama-3.3-70b-versatile` does not exist.',
            type: 'invalid_request_error',
            code: 'model_not_found',
          },
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(VALID_DISCOVERY_PAYLOAD) } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    // 1. With working fallback -> succeeds via OpenAI
    const aiWithFallback = buildAIProviderFromConfig(
      makeConfig({ primary: 'groq', fallbacks: ['openai'], maxRetries: 0 })
    );
    const res = await aiWithFallback.discoverKeywords({
      sourceType: 'seed_keyword',
      content: 'technical seo',
      country: 'US',
      language: 'en',
    });
    assert.equal(aiWithFallback.providerName, 'openai');
    assert.equal(res.keywords.length, 1);

    // 2. Without fallback -> returns 502 with model_not_found detail (never 500, never leaks key)
    const aiNoFallback = buildAIProviderFromConfig(
      makeConfig({ primary: 'groq', fallbacks: [], maxRetries: 0 })
    );
    await assert.rejects(
      () =>
        aiNoFallback.discoverKeywords({
          sourceType: 'seed_keyword',
          content: 'technical seo',
          country: 'US',
          language: 'en',
        }),
      /model_not_found/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('normalizeDiscoveryPayload handles realistic Groq variations and rejects genuinely invalid data', () => {
  const realisticGroqResponse = {
    main_topic: 'Predictive Maintenance in Industrial Automation',
    keywords: [
      {
        keyword: 'predictive maintenance solutions for factories',
        category: 'Technology',
        intent: 'Commercial',
        relevance_score: 0.94,
        rationale: 'High commercial intent for B2B manufacturing buyers',
      },
      {
        keyword: 'how does industrial IoT predictive maintenance work',
        category: 'Hardware',
        intent: 'Informational',
        relevance_score: 89,
      },
    ],
  };

  const normalized = normalizeDiscoveryPayload(realisticGroqResponse);
  assert.equal(normalized.keywords.length, 2);
  assert.equal(normalized.keywords[0].category, 'long_tail');
  assert.equal(normalized.keywords[0].intent, 'commercial');
  assert.equal(normalized.keywords[0].relevance_score, 94);
  assert.equal(normalized.keywords[1].category, 'question');
  assert.equal(normalized.keywords[1].intent, 'informational');
  assert.equal(normalized.keywords[1].relevance_score, 89);
  assert.deepEqual(normalized.missing_opportunities, []);
  assert.deepEqual(normalized.content_gaps, []);

  // Genuinely invalid responses must still be rejected
  assert.throws(() => normalizeDiscoveryPayload({ main_topic: 'Empty', keywords: [] }));
  assert.throws(() => normalizeDiscoveryPayload({ keywords: [{ category: 'primary' }] }));
  assert.throws(() => normalizeDiscoveryPayload('not-an-object'));

  // Insights normalization
  const normInsights = normalizeInsightsPayload({
    primary_focus_keyword: 'Ignition SCADA alarm management',
    search_intent: 'Commercial',
    keyword_relevance_summary: 'Strong B2B industrial alignment.',
    heading_recommendations: [{ level: 'h2', text: 'Alarm Rationalization Best Practices' }],
  });
  assert.equal(normInsights.search_intent, 'commercial');
  assert.equal(normInsights.heading_recommendations[0].level, 'H2');
  assert.throws(() => normalizeInsightsPayload({ primary_focus_keyword: 'only-one-field' }));
});
