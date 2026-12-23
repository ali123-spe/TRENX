import { resolveIndustryProfile } from '../../config/industryProfiles.js';
import { keywordIntelligenceCache } from './cache.js';
import { fetchGoogleTrendsIntelligence } from './providers/google-trends.js';
import { fetchAIIntelligence } from './providers/ai-intelligence.js';
import { EnvGoogleAdsProvider } from './providers/google-ads.js';
import { EnvSearchConsoleProvider } from './providers/search-console.js';
import { ConfigurableSerpProvider } from './providers/serp.js';
import {
  statusToLabel,
  type KeywordResearchRequest,
  type UnifiedKeywordIntelligenceResponse,
  type ProviderAvailabilityStatus,
  type ProviderStatusSummary,
  type GoogleTrendsProviderResult,
  type AIIntelligenceProviderResult,
  type GoogleAdsProviderResult,
  type SearchConsoleProviderResult,
  type SerpProviderResult,
} from './types.js';

const googleAds = new EnvGoogleAdsProvider();
const searchConsole = new EnvSearchConsoleProvider();
const serpProvider = new ConfigurableSerpProvider();

function providerStatus(
  id: ProviderStatusSummary['id'],
  name: string,
  status: ProviderAvailabilityStatus,
  configured: boolean,
  retrievedAt: string,
  reason?: string
): ProviderStatusSummary {
  return {
    id,
    name,
    status,
    statusLabel: statusToLabel(status),
    configured,
    retrievedAt,
    reason,
  };
}

function failedGoogleTrends(keyword: string, reason: string): GoogleTrendsProviderResult {
  return {
    exactKeyword: keyword,
    status: 'temporarily_unavailable',
    dataState: 'UNAVAILABLE',
    retrievedAt: new Date().toISOString(),
    latestInterest: null,
    averageInterest: null,
    peakInterest: null,
    interestOverTime: [],
    interestByRegion: [],
    relatedQueriesTop: [],
    relatedQueriesRising: [],
    relatedTopicsTop: [],
    reason,
  };
}

function failedAI(keyword: string, reason: string): AIIntelligenceProviderResult {
  return {
    status: 'temporarily_unavailable',
    provider: 'AI',
    model: 'unavailable',
    retrievedAt: new Date().toISOString(),
    origin: 'ai_generated',
    mainTopic: keyword,
    searchIntent: 'informational',
    searchIntentExplanation: 'AI analysis is currently unavailable.',
    industryRelevanceSummary: 'AI analysis is currently unavailable.',
    commercialPotential: 'Not available',
    contentRecommendations: [],
    clusters: [],
    relatedKeywords: [],
    longTailKeywords: [],
    questions: [],
    semanticVariations: [],
    reason,
  };
}

function failedGoogleAds(reason: string): GoogleAdsProviderResult {
  return {
    status: 'temporarily_unavailable',
    retrievedAt: new Date().toISOString(),
    avgMonthlySearches: null,
    threeMonthChange: null,
    yoyChange: null,
    competition: null,
    topOfPageBidLow: null,
    topOfPageBidHigh: null,
    reason,
  };
}

function failedSearchConsole(reason: string): SearchConsoleProviderResult {
  return {
    status: 'temporarily_unavailable',
    retrievedAt: new Date().toISOString(),
    impressions: null,
    clicks: null,
    ctr: null,
    averagePosition: null,
    topQueries: [],
    landingPages: [],
    reason,
  };
}

function failedSerp(reason: string): SerpProviderResult {
  return {
    status: 'temporarily_unavailable',
    retrievedAt: new Date().toISOString(),
    rankingUrls: [],
    relatedSearches: [],
    serpFeatures: [],
    competitorDomains: [],
    reason,
  };
}

function rejectionReason(result: PromiseSettledResult<unknown>): string {
  if (result.status === 'rejected') {
    return result.reason instanceof Error
      ? result.reason.message
      : String(result.reason);
  }
  return 'Provider unavailable.';
}

export async function researchKeyword(
  request: KeywordResearchRequest
): Promise<UnifiedKeywordIntelligenceResponse> {
  const keyword = request.keyword.trim();
  const country = request.country.toUpperCase();
  const language = request.language.toLowerCase();

  const profile = resolveIndustryProfile(
    request.industryProfileId,
    request.industry,
    request.industryFocusAreas
  );

  const cacheKey = [
    'keyword-intelligence',
    keyword.toLowerCase(),
    country,
    language,
    profile.id,
    profile.focusAreas.join(',').toLowerCase(),
  ].join(':');

  return keywordIntelligenceCache.coalesce(
    cacheKey,
    async () => {
      const [trendsResult, aiResult, adsResult, consoleResult, serpResult] =
        await Promise.allSettled([
          fetchGoogleTrendsIntelligence(keyword, country),
          fetchAIIntelligence(keyword, country, language, profile),
          googleAds.getKeywordMetrics(keyword, country, language),
          searchConsole.getKeywordPerformance(keyword),
          serpProvider.getSerpSnapshot(keyword, country, language),
        ]);

      const trends =
        trendsResult.status === 'fulfilled'
          ? trendsResult.value
          : failedGoogleTrends(keyword, rejectionReason(trendsResult));

      const ai =
        aiResult.status === 'fulfilled'
          ? aiResult.value
          : failedAI(keyword, rejectionReason(aiResult));

      const ads =
        adsResult.status === 'fulfilled'
          ? adsResult.value
          : failedGoogleAds(rejectionReason(adsResult));

      const gsc =
        consoleResult.status === 'fulfilled'
          ? consoleResult.value
          : failedSearchConsole(rejectionReason(consoleResult));

      const serp =
        serpResult.status === 'fulfilled'
          ? serpResult.value
          : failedSerp(rejectionReason(serpResult));

      const now = new Date().toISOString();

      const providerStatuses: ProviderStatusSummary[] = [
        providerStatus(
          'google_trends',
          'Google Trends',
          trends.status,
          true,
          trends.retrievedAt,
          trends.reason
        ),
        providerStatus(
          'ai_intelligence',
          'AI Intelligence',
          ai.status,
          true,
          ai.retrievedAt,
          ai.reason
        ),
        providerStatus(
          'google_ads',
          'Google Ads Keyword Planner',
          ads.status,
          googleAds.isConfigured(),
          ads.retrievedAt,
          ads.reason
        ),
        providerStatus(
          'search_console',
          'Google Search Console',
          gsc.status,
          searchConsole.isConfigured(),
          gsc.retrievedAt,
          gsc.reason
        ),
        providerStatus(
          'serp',
          'Search Results',
          serp.status,
          serpProvider.isConfigured(),
          serp.retrievedAt,
          serp.reason
        ),
      ];

      const availableCount = providerStatuses.filter(
        (provider) => provider.status === 'ok'
      ).length;

      const dataAvailability =
        `${availableCount} of ${providerStatuses.length} providers returned data.`;

      const searchVolume = ads.avgMonthlySearches;
      const cpcAvailable =
        ads.topOfPageBidLow !== null && ads.topOfPageBidHigh !== null;

      const contentOpportunities = [
        ...ai.contentRecommendations,
        ...(trends.relatedQueriesRising ?? []).map(
          (item) => `Rising Google Trends query: ${item.query}`
        ),
      ];

      return {
        keyword,
        country,
        language,
        industryProfile: {
          id: profile.id,
          name: profile.name,
        },
        generatedAt: now,
        cached: false,

        overview: {
          keyword,
          searchIntent:
            ai.status === 'ok' ? ai.searchIntent : 'unknown',
          industryRelevance:
            ai.status === 'ok'
              ? ai.industryRelevanceSummary
              : 'Industry relevance analysis unavailable.',
          dataAvailability,
        },

        metrics: {
          trendInterest: {
            value: trends.latestInterest,
            status: trends.status,
            displayValue:
              trends.latestInterest !== null
                ? `${trends.latestInterest}/100`
                : 'Not available',
            source: 'Google Trends',
            retrievedAt: trends.retrievedAt,
            note: 'Relative search interest, not absolute search volume.',
          },

          searchVolume: {
            value: searchVolume,
            status: ads.status,
            displayValue:
              searchVolume !== null
                ? searchVolume.toLocaleString()
                : 'Not available',
            source: 'Google Ads Keyword Planner',
            retrievedAt: ads.retrievedAt,
          },

          competition: {
            value: ads.competition,
            status: ads.status,
            displayValue: ads.competition ?? 'Not available',
            source: 'Google Ads Keyword Planner',
            retrievedAt: ads.retrievedAt,
          },

          cpcRange: {
            value: cpcAvailable
              ? `${ads.topOfPageBidLow} - ${ads.topOfPageBidHigh}`
              : null,
            status: ads.status,
            displayValue: cpcAvailable
              ? `${ads.topOfPageBidLow} - ${ads.topOfPageBidHigh}`
              : 'Not available',
            source: 'Google Ads Keyword Planner',
            retrievedAt: ads.retrievedAt,
          },

          regionalData: trends.interestByRegion.map((region) => ({
            region: region.region,
            value: region.value,
            source: 'Google Trends',
            retrievedAt: trends.retrievedAt,
          })),

          websitePerformance: {
            status: gsc.status,
            impressions: gsc.impressions,
            clicks: gsc.clicks,
            ctr: gsc.ctr,
            averagePosition: gsc.averagePosition,
            note: gsc.reason ?? 'Google Search Console performance data.',
          },
        },

        exactTrends: trends,

        serp,

        opportunities: {
          relatedKeywords: ai.relatedKeywords,
          longTailKeywords: ai.longTailKeywords,
          questions: ai.questions,
          semanticVariations: ai.semanticVariations,
          contentOpportunities,
        },

        aiIntelligence: {
          status: ai.status,
          origin: 'ai_generated',
          provider: ai.provider,
          model: ai.model,
          retrievedAt: ai.retrievedAt,
          searchIntentExplanation: ai.searchIntentExplanation,
          commercialPotential: ai.commercialPotential,
          contentRecommendations: ai.contentRecommendations,
          clusters: ai.clusters,
          reason: ai.reason,
        },

        providerStatuses,
      };
    },
    900
  );
}
