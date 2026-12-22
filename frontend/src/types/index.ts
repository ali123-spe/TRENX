export type SearchIntent =
  | 'informational'
  | 'commercial'
  | 'transactional'
  | 'navigational';

export type KeywordCategory =
  | 'primary'
  | 'secondary'
  | 'long_tail'
  | 'related'
  | 'question';

export type TrendsTimeframe =
  | 'now 1-d'
  | 'now 7-d'
  | 'today 1-m'
  | 'today 3-m'
  | 'today 6-m'
  | 'today 12-m';

export type TrendsSearchType = '' | 'images' | 'news' | 'youtube' | 'froogle';

export interface ResearchProject {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  target_country: string;
  language: string;
  industry: string | null;
  created_at: string;
  updated_at: string;
}

export interface DiscoveredKeyword {
  id?: string;
  keyword: string;
  category: KeywordCategory;
  intent: SearchIntent;
  relevance_score: number;
  rationale: string;
  is_saved?: boolean;
  project_id?: string;
  created_at?: string;
}

export interface ContentSource {
  id: string;
  project_id: string;
  source_type: 'article' | 'topic' | 'seed_keyword' | 'url';
  title: string | null;
  source_url: string | null;
  raw_content: string;
  target_country: string;
  language: string;
  industry: string | null;
  created_at: string;
}

export interface SavedCollection {
  id: string;
  name: string;
  description: string | null;
  keyword_count?: number;
  created_at: string;
}

export interface ActivityLog {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface DashboardSummary {
  total_projects: number;
  total_keywords: number;
  trending_keywords: Array<{
    keyword: string;
    latest_interest: number | null;
    status: string;
    retrieved_at: string | null;
  }>;
  recent_content: ContentSource[];
  recent_activity: ActivityLog[];
  saved_collections: SavedCollection[];
}

export interface TrendTimePoint {
  date: string;
  values: Record<string, number>;
  is_partial?: boolean;
}

export interface RegionInterestPoint {
  region: string;
  geo_code?: string;
  values: Record<string, number>;
}

export interface RelatedQueryItem {
  query: string;
  value: number | string;
}

export interface RelatedTopicItem {
  topic_title: string;
  topic_type: string;
  value: number | string;
}

export interface TrendsPayload<T> {
  status: 'ok' | 'partial' | 'unavailable';
  data_state?: 'LIVE' | 'CACHED' | 'UNAVAILABLE';
  provider: string;
  metric_type: 'relative_interest_0_100';
  retrieved_at: string;
  cached: boolean;
  stale?: boolean;
  reason?: string;
  data: T | null;
}

export interface KeywordAnalyticsBundle {
  keyword: string;
  timeframe: TrendsTimeframe;
  geo: string;
  cat: number;
  gprop: TrendsSearchType;
  interest_over_time: TrendsPayload<TrendTimePoint[]>;
  interest_by_region: TrendsPayload<RegionInterestPoint[]>;
  related_queries: TrendsPayload<{
    top: RelatedQueryItem[];
    rising: RelatedQueryItem[];
  }>;
  related_topics: TrendsPayload<{
    top: RelatedTopicItem[];
    rising: RelatedTopicItem[];
  }>;
}

export interface SeoInsightsResult {
  source_origin: 'ai_generated';
  model: string;
  provider: string;
  generated_at: string;
  primary_focus_keyword: string;
  secondary_keywords: string[];
  search_intent: SearchIntent;
  keyword_relevance_summary: string;
  content_gaps: string[];
  seo_title_suggestions: string[];
  meta_description_suggestions: string[];
  heading_recommendations: Array<{ level: 'H1' | 'H2' | 'H3'; text: string }>;
  faq_suggestions: Array<{ question: string; answer_outline: string }>;
}

export type McpConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error'
  | 'unconfigured';

export interface McpServerView {
  id: string;
  name: string;
  description: string;
  transport: 'inmemory' | 'stdio' | 'http';
  enabled: boolean;
  configured: boolean;
  status: McpConnectionStatus;
  statusReason?: string;
  toolCount: number;
  lastConnectedAt?: string;
  lastError?: string;
}

export interface McpStatusResponse {
  status: 'ok' | 'degraded';
  totalServers: number;
  connectedServers: number;
  unconfiguredServers: number;
  errorServers: number;
  totalTools: number;
  servers: McpServerView[];
}

export interface McpToolView {
  namespacedName: string;
  serverId: string;
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
}

export interface McpExecutionResult {
  tool: string;
  serverId: string;
  status: 'ok' | 'error';
  executedAt: string;
  durationMs: number;
  isError: boolean;
  content: unknown;
}
