import { env } from '../../config/env.js';
import { MemoryCache } from '../../utils/cache.js';

const TRENDS_CACHE_TTL_SECONDS = 86_400;
const trendsCache = new MemoryCache(TRENDS_CACHE_TTL_SECONDS);

interface TrendsDataset {
  status?: string;
  data_state?: 'LIVE' | 'CACHED' | 'UNAVAILABLE';
  data?: unknown;
}

interface KeywordBundle {
  interest_over_time?: TrendsDataset;
  interest_by_region?: TrendsDataset;
  related_queries?: TrendsDataset;
  related_topics?: TrendsDataset;
}

function hasUsableData(dataset?: TrendsDataset): boolean {
  if (!dataset || dataset.status !== 'ok' || dataset.data == null) {
    return false;
  }

  if (Array.isArray(dataset.data)) {
    return dataset.data.length > 0;
  }

  if (typeof dataset.data === 'object') {
    return Object.values(dataset.data as Record<string, unknown>)
      .some((value) => Array.isArray(value) && value.length > 0);
  }

  return false;
}

function hasAnyUsableBundleData(bundle?: KeywordBundle): boolean {
  if (!bundle) return false;

  return [
    bundle.interest_over_time,
    bundle.interest_by_region,
    bundle.related_queries,
    bundle.related_topics,
  ].some(hasUsableData);
}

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
  body?: unknown,
  timeoutMs = 90_000
): Promise<T> {
  const url = `${env.TRENDS_SERVICE_URL.replace(/\/$/, '')}${path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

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
    const key = `trends:bundle:${JSON.stringify({
      keyword: params.keyword.trim().toLowerCase(),
      timeframe: params.timeframe,
      geo: params.geo.trim().toUpperCase(),
      cat: params.cat,
      gprop: params.gprop,
    })}`;

    const cached = trendsCache.get<KeywordBundle>(key);

    if (cached && hasAnyUsableBundleData(cached)) {
      return cached;
    }

    const fresh = await trendsCache.coalesce(
      key,
      () => callTrendsService<KeywordBundle>('/keyword-bundle', 'POST', params),
      TRENDS_CACHE_TTL_SECONDS
    );

    if (!hasAnyUsableBundleData(fresh)) {
      trendsCache.set(key, fresh, 15);
    }

    return fresh;
  },

  async compareKeywords(params: {
    keywords: string[];
    timeframe: string;
    geo: string;
    cat: number;
    gprop: string;
  }) {
    const key = `trends:compare:${JSON.stringify({
      keywords: params.keywords.map((k) => k.trim().toLowerCase()),
      timeframe: params.timeframe,
      geo: params.geo.trim().toUpperCase(),
      cat: params.cat,
      gprop: params.gprop,
    })}`;

    const cached = trendsCache.get<{
      interest_over_time?: { status?: string };
    }>(key);

    if (cached && cached.interest_over_time?.status === 'ok') {
      return cached;
    }

    const fresh = await trendsCache.coalesce(
      key,
      () => callTrendsService('/compare', 'POST', params),
      TRENDS_CACHE_TTL_SECONDS
    );

    const typed = fresh as { interest_over_time?: { status?: string } };

    if (typed?.interest_over_time?.status !== 'ok') {
      trendsCache.set(key, fresh, 15);
    }

    return fresh;
  },

  async getHealth() {
    return callTrendsService<Record<string, unknown>>('/health', 'GET');
  },
};