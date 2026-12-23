import { trendsClient } from '../../trends/trendsClient.js';
import type { GoogleTrendsProviderResult } from '../types.js';

interface RawBundle {
interest_over_time?: {
status?: string;
data_state?: 'LIVE' | 'CACHED' | 'UNAVAILABLE';
retrieved_at?: string;
reason?: string;
data?: Array<{ date: string; values: Record<string, number> }>;
};
interest_by_region?: {
status?: string;
data_state?: 'LIVE' | 'CACHED' | 'UNAVAILABLE';
retrieved_at?: string;
reason?: string;
data?: Array<{ region: string; values: Record<string, number> }>;
};
related_queries?: {
status?: string;
data_state?: 'LIVE' | 'CACHED' | 'UNAVAILABLE';
retrieved_at?: string;
reason?: string;
data?: {
top?: Array<{ query: string; value: string | number }>;
rising?: Array<{ query: string; value: string | number }>;
};
};
related_topics?: {
status?: string;
data_state?: 'LIVE' | 'CACHED' | 'UNAVAILABLE';
retrieved_at?: string;
reason?: string;
data?: {
top?: Array<{ topic_title: string; topic_type: string; value: string | number }>;
};
};
}

function extractBroadCandidate(keyword: string): string | null {
const stopWords = new Set(['in', 'for', 'of', 'the', 'and', 'with', 'to', 'on', 'best']);
const tokens = keyword
.trim()
.split(/\s+/)
.filter((t) => t.length > 1 && !stopWords.has(t.toLowerCase()));

if (tokens.length <= 2) return null;
return tokens.slice(0, 2).join(' ');
}

export async function fetchGoogleTrendsIntelligence(
keyword: string,
country: string
): Promise<GoogleTrendsProviderResult> {
const nowIso = new Date().toISOString();
const geo = country === 'WW' ? '' : country;

try {
const bundle = (await trendsClient.getKeywordBundle({
keyword,
timeframe: 'today 12-m',
geo,
cat: 0,
gprop: '',
})) as RawBundle;

const iot = bundle.interest_over_time;
const retrievedAt = iot?.retrieved_at ?? nowIso;

const points = (iot?.data ?? []).map((p) => ({
  date: p.date.slice(0, 10),
  value: p.values?.[keyword] ?? 0,
}));

const hasExactTimeline = iot?.status === 'ok' && points.length > 0;
const values = points.map((p) => p.value);

const latestInterest = hasExactTimeline ? values[values.length - 1] : null;
const peakInterest = hasExactTimeline ? Math.max(...values) : null;
const averageInterest = hasExactTimeline
  ? Math.round(values.reduce((a, b) => a + b, 0) / values.length)
  : null;

const regions = (bundle.interest_by_region?.data ?? [])
  .slice(0, 15)
  .map((r) => ({
    region: r.region,
    value: r.values?.[keyword] ?? 0,
  }));

const relatedTop = bundle.related_queries?.data?.top ?? [];
const relatedRising = bundle.related_queries?.data?.rising ?? [];

const relatedTopics = (bundle.related_topics?.data?.top ?? []).map((t) => ({
  topic: t.topic_title,
  type: t.topic_type,
  value: t.value,
}));

const hasPartialData =
  regions.length > 0 ||
  relatedTop.length > 0 ||
  relatedRising.length > 0 ||
  relatedTopics.length > 0;

const isRateLimited = Boolean(
  iot?.reason &&
    (iot.reason.includes('429') ||
      iot.reason.toLowerCase().includes('circuit breaker'))
);

let broadTermFallback: GoogleTrendsProviderResult['broadTermFallback'];

if (!hasExactTimeline && !isRateLimited && !hasPartialData) {
  const broadTerm = extractBroadCandidate(keyword);

  if (broadTerm) {
    try {
      const broadBundle = (await trendsClient.getKeywordBundle({
        keyword: broadTerm,
        timeframe: 'today 12-m',
        geo,
        cat: 0,
        gprop: '',
      })) as RawBundle;

      const broadPoints = (broadBundle.interest_over_time?.data ?? []).map((p) => ({
        date: p.date.slice(0, 10),
        value: p.values?.[broadTerm] ?? 0,
      }));

      if (
        broadBundle.interest_over_time?.status === 'ok' &&
        broadPoints.length > 0
      ) {
        broadTermFallback = {
          broadTerm,
          note: `Exact keyword "${keyword}" had no Google Trends timeline. Showing separate data for broader term "${broadTerm}".`,
          latestInterest: broadPoints[broadPoints.length - 1].value,
          interestOverTime: broadPoints,
          retrievedAt:
            broadBundle.interest_over_time.retrieved_at ?? nowIso,
        };
      }
    } catch {
      // Ignore broader-term fallback failures.
    }
  }
}

const status = hasExactTimeline || hasPartialData
  ? 'ok'
  : isRateLimited
    ? 'temporarily_unavailable'
    : 'not_available';

const dataState =
  iot?.data_state === 'LIVE' ||
  iot?.data_state === 'CACHED'
    ? iot.data_state
    : hasPartialData
      ? (
          bundle.interest_by_region?.data_state === 'CACHED' ||
          bundle.related_queries?.data_state === 'CACHED' ||
          bundle.related_topics?.data_state === 'CACHED'
            ? 'CACHED'
            : 'LIVE'
        )
      : 'UNAVAILABLE';

const reasons = [
  iot?.reason,
  bundle.interest_by_region?.reason,
  bundle.related_queries?.reason,
  bundle.related_topics?.reason,
].filter(Boolean);

return {
  exactKeyword: keyword,
  status,
  dataState,
  retrievedAt,
  latestInterest,
  averageInterest,
  peakInterest,
  interestOverTime: points,
  interestByRegion: regions,
  relatedQueriesTop: relatedTop,
  relatedQueriesRising: relatedRising,
  relatedTopicsTop: relatedTopics,
  broadTermFallback,
  reason: status === 'ok' && !hasExactTimeline
    ? 'Partial Google Trends data available. Exact keyword timeline is unavailable.'
    : reasons[0],
};

} catch (err) {
return {
exactKeyword: keyword,
status: 'temporarily_unavailable',
dataState: 'UNAVAILABLE',
retrievedAt: nowIso,
latestInterest: null,
averageInterest: null,
peakInterest: null,
interestOverTime: [],
interestByRegion: [],
relatedQueriesTop: [],
relatedQueriesRising: [],
relatedTopicsTop: [],
reason: err instanceof Error ? err.message : 'Google Trends service unreachable.',
};
}
}