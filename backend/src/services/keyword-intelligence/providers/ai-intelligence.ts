import type { IndustryProfile } from '../../../config/industryProfiles.js';
import { createAIProvider } from '../../ai/providers.js';
import type { AIIntelligenceProviderResult, ProvenancedKeywordItem } from '../types.js';

export async function fetchAIIntelligence(
  keyword: string,
  country: string,
  language: string,
  profile: IndustryProfile
): Promise<AIIntelligenceProviderResult> {
  const retrievedAt = new Date().toISOString();
  try {
    const ai = createAIProvider();
    const [discovery, insights] = await Promise.all([
      ai.discoverKeywords({
        sourceType: 'seed_keyword',
        content: keyword,
        country,
        language,
        industry: profile.name,
        industryProfile: profile,
      }),
      ai.generateSeoInsights({
        content: `Keyword: "${keyword}". Industry: "${profile.name}" (Focus: ${profile.focusAreas.join(', ')}). Target country: ${country}. Explain search intent, commercial potential, and content recommendations without inventing search volume or CPC.`,
        targetKeyword: keyword,
        country,
        language,
        industry: profile.name,
      }),
    ]);

    const sourceLabel = `AI (${ai.providerName}/${ai.modelName})`;

    const toProvenanced = (
      type: ProvenancedKeywordItem['type'],
      items: typeof discovery.keywords
    ): ProvenancedKeywordItem[] =>
      items.map((k) => ({
        keyword: k.keyword,
        type,
        intent: k.intent,
        source: sourceLabel,
        retrievedAt,
        rationale: k.rationale,
      }));

    const relatedKeywords = toProvenanced(
      'related',
      discovery.keywords.filter((k) => k.category === 'primary' || k.category === 'secondary' || k.category === 'related')
    );
    const longTailKeywords = toProvenanced(
      'long_tail',
      discovery.keywords.filter((k) => k.category === 'long_tail')
    );
    const questions = toProvenanced(
      'question',
      discovery.keywords.filter((k) => k.category === 'question')
    );

    const semanticVariations: ProvenancedKeywordItem[] = insights.secondary_keywords.map((kw) => ({
      keyword: kw,
      type: 'semantic',
      intent: insights.search_intent,
      source: sourceLabel,
      retrievedAt,
      rationale: 'Semantic variation identified from topic context',
    }));

    const commercialCount = discovery.keywords.filter(
      (k) => k.intent === 'commercial' || k.intent === 'transactional'
    ).length;
    const commercialPotential =
      commercialCount >= 5
        ? `High B2B commercial/transactional alignment (${commercialCount} commercial/transactional terms identified).`
        : commercialCount >= 2
        ? `Moderate commercial alignment (${commercialCount} commercial/transactional terms identified alongside informational research).`
        : 'Primarily informational/top-of-funnel research intent.';

    const clusters = [
      {
        clusterName: 'Core & Commercial Terms',
        keywords: relatedKeywords.slice(0, 6).map((k) => k.keyword),
      },
      {
        clusterName: 'Long-Tail Specifications',
        keywords: longTailKeywords.slice(0, 6).map((k) => k.keyword),
      },
      {
        clusterName: 'Buyer & Engineering Questions',
        keywords: questions.slice(0, 6).map((k) => k.keyword),
      },
    ].filter((c) => c.keywords.length > 0);

    return {
      status: 'ok',
      provider: ai.providerName,
      model: ai.modelName,
      retrievedAt,
      origin: 'ai_generated',
      mainTopic: discovery.main_topic || keyword,
      searchIntent: insights.search_intent,
      searchIntentExplanation: insights.keyword_relevance_summary,
      industryRelevanceSummary: insights.keyword_relevance_summary,
      commercialPotential,
      contentRecommendations: [
        ...insights.content_gaps,
        ...insights.seo_title_suggestions.map((t) => `Title idea: ${t}`),
      ].slice(0, 8),
      clusters,
      relatedKeywords,
      longTailKeywords,
      questions,
      semanticVariations,
    };
  } catch (err) {
    return {
      status: 'temporarily_unavailable',
      provider: 'ai',
      model: 'unavailable',
      retrievedAt,
      origin: 'ai_generated',
      mainTopic: keyword,
      searchIntent: 'informational',
      searchIntentExplanation: 'AI intelligence is temporarily unavailable.',
      industryRelevanceSummary: 'AI intelligence is temporarily unavailable.',
      commercialPotential: 'Not available',
      contentRecommendations: [],
      clusters: [],
      relatedKeywords: [],
      longTailKeywords: [],
      questions: [],
      semanticVariations: [],
      reason: err instanceof Error ? err.message : 'AI provider unavailable.',
    };
  }
}
