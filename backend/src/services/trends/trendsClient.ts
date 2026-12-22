import { env } from '../../config/env.js';
import { MemoryCache } from '../../utils/cache.js';

const trendsCache = new MemoryCache(env.CACHE_TTL_SECONDS);

function buildHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (env.TRENDS_SERVICE_API_KEY) {
    headers['X-Trends-Api-Key'] = env.TRENDS_SERVICE_API_KEY;
  }
  return headers;
}

async function callTrendsService<T>(
  path: string,
  method: 'GET' | 'POST',
  body?: unknown
): Promise<T> {
  const url = `${env.TRENDS_SERVICE_URL.replace(/\/$/, '')}${path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);

  try {
    const res = await fetch(url, {
      method,
      signal: controller.signal,
      headers: buildHeaders(),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    if (!res.ok) {
      throw new Error(`Trends microservice returned HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export const trendsClient = {
  async getCapabilities() {
    return trendsCache.coalesce('trends:capabilities', () =>
      callTrendsService('/capabilities', 'GET')
    );
  },

  async getSuggestions(keyword: string) {
    const key = `trends:sug:${keyword.toLowerCase().trim()}`;
    return trendsCache.coalesce(key, () =>
      callTrendsService(`/suggestions?keyword=${encodeURIComponent(keyword)}`, 'GET')
    );
  },

  async getKeywordBundle(params: {
    keyword: string;
    timeframe: string;
    geo: string;
    cat: number;
    gprop: string;
  }) {
    const key = `trends:bundle:${JSON.stringify(params)}`;
    return trendsCache.coalesce(key, () =>
      callTrendsService('/keyword-bundle', 'POST', params)
    );
  },

  async compareKeywords(params: {
    keywords: string[];
    timeframe: string;
    geo: string;
    cat: number;
    gprop: string;
  }) {
    const key = `trends:compare:${JSON.stringify(params)}`;
    return trendsCache.coalesce(key, () =>
      callTrendsService('/compare', 'POST', params)
    );
  },

  async getHealth() {
    return callTrendsService<{ status: string; provider: string }>('/health', 'GET');
  },
};
