import type { SearchIntent } from '../ai/types.js';

export type ProviderAvailabilityStatus =
  | 'ok'
  | 'not_connected'
  | 'not_available'
  | 'temporarily_unavailable';

export type ProviderId =
  | 'google_trends'
  | 'google_ads'
  | 'search_console'
  | 'serp'
  | 'ai_intelligence';

export interface ProviderStatusSummary {
  id: ProviderId;
  name: string;
  status: ProviderAvailabilityStatus;
  statusLabel: 'Available' | 'Not connected' | 'Not available' | 'Temporarily unavailable';
  configured: boolean;
  retrievedAt: string;
  cached?: boolean;
  reason?: string;
}

export interface ProvenancedMetric<T> {
  value: T | null;
  status: ProviderAvailabilityStatus;
  displayValue: string;
  source: string;
  retrievedAt: string;
  note?: string;
}

export interface ProvenancedKeywordItem {
  keyword: string;
  type: 'related' | 'long_tail' | 'question' | 'semantic';
  intent?: SearchIntent;
  source: string;
  retrievedAt: string;
  rationale?: string;
}

export interface GoogleTrendsProviderResult {
  exactKeyword: string;
  status: ProviderAvailabilityStatus;
  dataState: 'LIVE' | 'CACHED' | 'UNAVAILABLE';
  retrievedAt: string;
  latestInterest: number | null;
  averageInterest: number | null;
  peakInterest: number | null;
  interestOverTime: Array<{ date: string; value: number }>;
  interestByRegion: Array<{ region: string; value: number }>;
  relatedQueriesTop: Array<{ query: string; value: string | number }>;
  relatedQueriesRising: Array<{ query: string; value: string | number }>;
  relatedTopicsTop: Array<{ topic: string; type: string; value: string | number }>;
  broadTermFallback?: {
    broadTerm: string;
    note: string;
    latestInterest: number | null;
    interestOverTime: Array<{ date: string; value: number }>;
    retrievedAt: string;
  };
  reason?: string;
}

export interface GoogleAdsProviderResult {
  status: ProviderAvailabilityStatus;
  retrievedAt: string;
  avgMonthlySearches: number | null;
  threeMonthChange: string | null;
  yoyChange: string | null;
  competition: string | null;
  topOfPageBidLow: number | null;
  topOfPageBidHigh: number | null;
  reason?: string;
}

export interface SearchConsoleProviderResult {
  status: ProviderAvailabilityStatus;
  retrievedAt: string;
  impressions: number | null;
  clicks: number | null;
  ctr: number | null;
  averagePosition: number | null;
  topQueries: Array<{ query: string; impressions: number; clicks: number }>;
  landingPages: Array<{ url: string; impressions: number; clicks: number }>;
  reason?: string;
}

export interface SerpProviderResult {
  status: ProviderAvailabilityStatus;
  retrievedAt: string;
  rankingUrls: Array<{ position: number; url: string; title: string; domain: string }>;
  relatedSearches: string[];
  serpFeatures: string[];
  competitorDomains: string[];
  reason?: string;
}

export interface AIIntelligenceProviderResult {
  status: ProviderAvailabilityStatus;
  provider: string;
  model: string;
  retrievedAt: string;
  origin: 'ai_generated';
  mainTopic: string;
  searchIntent: SearchIntent;
  searchIntentExplanation: string;
  industryRelevanceSummary: string;
  commercialPotential: string;
  contentRecommendations: string[];
  clusters: Array<{ clusterName: string; keywords: string[] }>;
  relatedKeywords: ProvenancedKeywordItem[];
  longTailKeywords: ProvenancedKeywordItem[];
  questions: ProvenancedKeywordItem[];
  semanticVariations: ProvenancedKeywordItem[];
  reason?: string;
}

export interface UnifiedKeywordIntelligenceResponse {
  keyword: string;
  country: string;
  language: string;
  industryProfile: {
    id: string;
    name: string;
  };
  generatedAt: string;
  cached: boolean;
  overview: {
    keyword: string;
    searchIntent: SearchIntent | 'unknown';
    industryRelevance: string;
    dataAvailability: string;
  };
  metrics: {
    trendInterest: ProvenancedMetric<number>;
    searchVolume: ProvenancedMetric<number>;
    competition: ProvenancedMetric<string>;
    cpcRange: ProvenancedMetric<string>;
    regionalData: Array<{ region: string; value: number; source: string; retrievedAt: string }>;
    websitePerformance: {
      status: ProviderAvailabilityStatus;
      impressions: number | null;
      clicks: number | null;
      ctr: number | null;
      averagePosition: number | null;
      note: string;
    };
  };
  exactTrends: GoogleTrendsProviderResult;
  serp: SerpProviderResult;
  opportunities: {
    relatedKeywords: ProvenancedKeywordItem[];
    longTailKeywords: ProvenancedKeywordItem[];
    questions: ProvenancedKeywordItem[];
    semanticVariations: ProvenancedKeywordItem[];
    contentOpportunities: string[];
  };
  aiIntelligence: {
    status: ProviderAvailabilityStatus;
    origin: 'ai_generated';
    provider: string;
    model: string;
    retrievedAt: string;
    searchIntentExplanation: string;
    commercialPotential: string;
    contentRecommendations: string[];
    clusters: Array<{ clusterName: string; keywords: string[] }>;
    reason?: string;
  };
  providerStatuses: ProviderStatusSummary[];
}

export interface KeywordResearchRequest {
  keyword: string;
  country: string;
  language: string;
  industryProfileId?: string;
  industry?: string;
  industryFocusAreas?: string[];
}

export function statusToLabel(
  status: ProviderAvailabilityStatus
): ProviderStatusSummary['statusLabel'] {
  switch (status) {
    case 'ok':
      return 'Available';
    case 'not_connected':
      return 'Not connected';
    case 'temporarily_unavailable':
      return 'Temporarily unavailable';
    case 'not_available':
    default:
      return 'Not available';
  }
}
