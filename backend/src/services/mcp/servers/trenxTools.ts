import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { createAIProvider } from '../../ai/providers.js';
import { extractTextFromUrl } from '../../scraper/urlExtractor.js';
import { trendsClient } from '../../trends/trendsClient.js';

const timeframeEnum = z
  .enum(['now 1-d', 'now 7-d', 'today 1-m', 'today 3-m', 'today 6-m', 'today 12-m'])
  .default('today 12-m');

const gpropEnum = z.enum(['', 'images', 'news', 'youtube', 'froogle']).default('');

function jsonTextResult(payload: unknown, isError = false) {
  return {
    isError,
    content: [{ type: 'text' as const, text: JSON.stringify(payload) }],
  };
}

export function createTrendsMcpServer(): McpServer {
  const server = new McpServer({ name: 'trenx-trends', version: '1.0.0' });

  const singleKeywordShape = {
    keyword: z.string().min(1).max(120),
    timeframe: timeframeEnum,
    geo: z.string().max(16).default('US'),
    cat: z.coerce.number().int().min(0).default(0),
    gprop: gpropEnum,
  };

  server.registerTool(
    'trends_interest_over_time',
    {
      title: 'Google Trends Interest Over Time',
      description: 'Retrieve relative search interest (0-100) over time from the TRENX Trends service.',
      inputSchema: singleKeywordShape,
    },
    async (args) => {
      const bundle = (await trendsClient.getKeywordBundle(args)) as {
        interest_over_time?: unknown;
      };
      return jsonTextResult(bundle.interest_over_time ?? bundle);
    }
  );

  server.registerTool(
    'trends_interest_by_region',
    {
      title: 'Google Trends Regional Interest',
      description: 'Retrieve relative search interest (0-100) by geographic region.',
      inputSchema: singleKeywordShape,
    },
    async (args) => {
      const bundle = (await trendsClient.getKeywordBundle(args)) as {
        interest_by_region?: unknown;
      };
      return jsonTextResult(bundle.interest_by_region ?? bundle);
    }
  );

  server.registerTool(
    'trends_related_queries',
    {
      title: 'Google Trends Related Queries',
      description: 'Retrieve top and rising related queries for a keyword.',
      inputSchema: singleKeywordShape,
    },
    async (args) => {
      const bundle = (await trendsClient.getKeywordBundle(args)) as {
        related_queries?: unknown;
      };
      return jsonTextResult(bundle.related_queries ?? bundle);
    }
  );

  server.registerTool(
    'trends_related_topics',
    {
      title: 'Google Trends Related Topics',
      description: 'Retrieve top and rising related topics for a keyword.',
      inputSchema: singleKeywordShape,
    },
    async (args) => {
      const bundle = (await trendsClient.getKeywordBundle(args)) as {
        related_topics?: unknown;
      };
      return jsonTextResult(bundle.related_topics ?? bundle);
    }
  );

  server.registerTool(
    'trends_compare_keywords',
    {
      title: 'Google Trends Keyword Comparison',
      description: 'Compare up to 5 keywords for relative interest over time and by region.',
      inputSchema: {
        keywords: z.array(z.string().min(1).max(120)).min(2).max(5),
        timeframe: timeframeEnum,
        geo: z.string().max(16).default('US'),
        cat: z.coerce.number().int().min(0).default(0),
        gprop: gpropEnum,
      },
    },
    async (args) => {
      const comparison = await trendsClient.compareKeywords(args);
      return jsonTextResult(comparison);
    }
  );

  return server;
}

export function createKeywordMcpServer(): McpServer {
  const server = new McpServer({ name: 'trenx-keywords', version: '1.0.0' });

  server.registerTool(
    'keywords_suggestions',
    {
      title: 'Keyword Topic Suggestions',
      description: 'Fetch keyword/topic autocomplete suggestions from the TRENX Trends service.',
      inputSchema: {
        keyword: z.string().min(1).max(120),
      },
    },
    async ({ keyword }) => {
      const suggestions = await trendsClient.getSuggestions(keyword);
      return jsonTextResult(suggestions);
    }
  );

  server.registerTool(
    'keywords_discover',
    {
      title: 'AI Keyword Discovery',
      description: 'Analyze article content, topic, seed keyword, or URL to discover categorized SEO keywords.',
      inputSchema: {
        sourceType: z.enum(['article', 'topic', 'seed_keyword', 'url']),
        content: z.string().min(2).max(50000),
        country: z.string().min(2).max(10).default('US'),
        language: z.string().min(2).max(10).default('en'),
        industry: z.string().max(100).optional(),
      },
    },
    async (args) => {
      let analysisText = args.content.trim();
      let extractedTitle: string | null = null;
      if (args.sourceType === 'url') {
        const extracted = await extractTextFromUrl(analysisText);
        extractedTitle = extracted.title;
        analysisText = `Title: ${extracted.title}\n\n${extracted.text}`;
      }
      const ai = createAIProvider();
      const discovery = await ai.discoverKeywords({
        sourceType: args.sourceType,
        content: analysisText,
        country: args.country,
        language: args.language,
        industry: args.industry,
      });
      return jsonTextResult({ extractedTitle, ...discovery });
    }
  );

  return server;
}

export function createWebsiteMcpServer(): McpServer {
  const server = new McpServer({ name: 'trenx-website', version: '1.0.0' });

  server.registerTool(
    'website_extract_content',
    {
      title: 'Safe Website Content Extraction',
      description: 'Extract readable title and body text from a public HTTP/HTTPS URL with SSRF protection.',
      inputSchema: {
        url: z.string().url(),
      },
    },
    async ({ url }) => {
      const extracted = await extractTextFromUrl(url);
      return jsonTextResult(extracted);
    }
  );

  server.registerTool(
    'website_analyze_seo',
    {
      title: 'Website SEO Content Analysis',
      description: 'Safely extract a public webpage and generate structured SEO recommendations.',
      inputSchema: {
        url: z.string().url(),
        country: z.string().min(2).max(10).default('US'),
        language: z.string().min(2).max(10).default('en'),
        industry: z.string().max(100).optional(),
      },
    },
    async ({ url, country, language, industry }) => {
      const extracted = await extractTextFromUrl(url);
      const ai = createAIProvider();
      const insights = await ai.generateSeoInsights({
        content: `Title: ${extracted.title}\n\n${extracted.text}`,
        country,
        language,
        industry,
      });
      return jsonTextResult({
        finalUrl: extracted.finalUrl,
        title: extracted.title,
        insights,
      });
    }
  );

  return server;
}
