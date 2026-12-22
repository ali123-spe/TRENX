import { logger } from '../../config/logger.js';
import { McpClientManager } from './manager.js';
import {
  createKeywordMcpServer,
  createTrendsMcpServer,
  createWebsiteMcpServer,
} from './servers/trenxTools.js';

export const mcpManager = new McpClientManager();

let initialized = false;

export async function initializeMcpRegistry(): Promise<void> {
  if (initialized) return;
  initialized = true;

  mcpManager.registerServer(
    {
      id: 'trenx-trends',
      name: 'TRENX Google Trends',
      description: 'Google Trends interest over time, regions, related queries/topics, and comparison.',
      transport: 'inmemory',
      enabled: true,
      configured: true,
      timeoutMs: 30_000,
      maxRetries: 1,
      allowedTools: [
        'trends_interest_over_time',
        'trends_interest_by_region',
        'trends_related_queries',
        'trends_related_topics',
        'trends_compare_keywords',
      ],
    },
    createTrendsMcpServer
  );

  mcpManager.registerServer(
    {
      id: 'trenx-keywords',
      name: 'TRENX Keyword Intelligence',
      description: 'Keyword suggestions and AI-assisted keyword discovery.',
      transport: 'inmemory',
      enabled: true,
      configured: true,
      timeoutMs: 30_000,
      maxRetries: 1,
      allowedTools: ['keywords_suggestions', 'keywords_discover'],
    },
    createKeywordMcpServer
  );

  mcpManager.registerServer(
    {
      id: 'trenx-website',
      name: 'TRENX Website Intelligence',
      description: 'SSRF-protected public webpage extraction and SEO content analysis.',
      transport: 'inmemory',
      enabled: true,
      configured: true,
      timeoutMs: 25_000,
      maxRetries: 1,
      allowedTools: ['website_extract_content', 'website_analyze_seo'],
    },
    createWebsiteMcpServer
  );

  // Architecture placeholders for future OAuth / service-account integrations (never fabricate data)
  mcpManager.registerServer({
    id: 'google-search-console',
    name: 'Google Search Console',
    description: 'Search Console queries, clicks, impressions, and indexing diagnostics.',
    transport: 'http',
    enabled: true,
    configured: false,
    statusReason: 'Unconfigured: Google Search Console OAuth 2.0 credentials are not configured.',
    timeoutMs: 15_000,
  });

  mcpManager.registerServer({
    id: 'google-analytics',
    name: 'Google Analytics (GA4)',
    description: 'GA4 organic traffic, landing page engagement, and conversion attribution.',
    transport: 'http',
    enabled: true,
    configured: false,
    statusReason: 'Unconfigured: Google Analytics credentials and property permissions are not configured.',
    timeoutMs: 15_000,
  });

  for (const id of ['trenx-trends', 'trenx-keywords', 'trenx-website']) {
    try {
      await mcpManager.connect(id);
    } catch (err) {
      logger.warn(`Failed initial MCP connection for "${id}"`, {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
