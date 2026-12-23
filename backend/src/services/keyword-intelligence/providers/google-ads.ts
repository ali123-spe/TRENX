import type { GoogleAdsProviderResult } from '../types.js';

export interface GoogleAdsProvider {
  isConfigured(): boolean;
  getKeywordMetrics(keyword: string, country: string, language: string): Promise<GoogleAdsProviderResult>;
}

export class EnvGoogleAdsProvider implements GoogleAdsProvider {
  isConfigured(): boolean {
    return Boolean(
      process.env.GOOGLE_ADS_DEVELOPER_TOKEN?.trim() &&
        process.env.GOOGLE_ADS_CUSTOMER_ID?.trim()
    );
  }

  async getKeywordMetrics(_keyword: string, _country: string, _language: string): Promise<GoogleAdsProviderResult> {
    const retrievedAt = new Date().toISOString();
    if (!this.isConfigured()) {
      return {
        status: 'not_connected',
        retrievedAt,
        avgMonthlySearches: null,
        threeMonthChange: null,
        yoyChange: null,
        competition: null,
        topOfPageBidLow: null,
        topOfPageBidHigh: null,
        reason:
          'Google Ads Keyword Planner credentials (GOOGLE_ADS_DEVELOPER_TOKEN, GOOGLE_ADS_CUSTOMER_ID) are not configured.',
      };
    }

    // Real Google Ads API integration point when developer token & OAuth refresh token are supplied
    return {
      status: 'not_available',
      retrievedAt,
      avgMonthlySearches: null,
      threeMonthChange: null,
      yoyChange: null,
      competition: null,
      topOfPageBidLow: null,
      topOfPageBidHigh: null,
      reason: 'Google Ads Keyword Planner API client adapter pending OAuth token exchange.',
    };
  }
}

