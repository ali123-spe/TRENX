import type { SearchConsoleProviderResult } from '../types.js';

export interface SearchConsoleProvider {
  isConfigured(): boolean;
  getKeywordPerformance(keyword: string): Promise<SearchConsoleProviderResult>;
}

export class EnvSearchConsoleProvider implements SearchConsoleProvider {
  isConfigured(): boolean {
    return Boolean(
      process.env.GSC_CLIENT_ID?.trim() &&
        process.env.GSC_SITE_URL?.trim()
    );
  }

  async getKeywordPerformance(_keyword: string): Promise<SearchConsoleProviderResult> {
    const retrievedAt = new Date().toISOString();
    if (!this.isConfigured()) {
      return {
        status: 'not_connected',
        retrievedAt,
        impressions: null,
        clicks: null,
        ctr: null,
        averagePosition: null,
        topQueries: [],
        landingPages: [],
        reason:
          'Google Search Console OAuth (GSC_CLIENT_ID, GSC_SITE_URL) is not connected.',
      };
    }

    return {
      status: 'not_available',
      retrievedAt,
      impressions: null,
      clicks: null,
      ctr: null,
      averagePosition: null,
      topQueries: [],
      landingPages: [],
      reason: 'Google Search Console OAuth token not authorized.',
    };
  }
}

