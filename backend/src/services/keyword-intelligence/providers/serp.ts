import type { SerpProviderResult } from '../types.js';

export interface SerpProvider {
  isConfigured(): boolean;
  getSerpSnapshot(keyword: string, country: string, language: string): Promise<SerpProviderResult>;
}

export class ConfigurableSerpProvider implements SerpProvider {
  isConfigured(): boolean {
    return Boolean(process.env.SERP_API_KEY?.trim());
  }

  async getSerpSnapshot(_keyword: string, _country: string, _language: string): Promise<SerpProviderResult> {
    const retrievedAt = new Date().toISOString();
    if (!this.isConfigured()) {
      return {
        status: 'not_connected',
        retrievedAt,
        rankingUrls: [],
        relatedSearches: [],
        serpFeatures: [],
        competitorDomains: [],
        reason: 'SERP API provider (SERP_API_KEY) is not configured.',
      };
    }

    return {
      status: 'not_available',
      retrievedAt,
      rankingUrls: [],
      relatedSearches: [],
      serpFeatures: [],
      competitorDomains: [],
      reason: 'SERP API provider adapter awaiting active endpoint configuration.',
    };
  }
}

