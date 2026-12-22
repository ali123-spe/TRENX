export type McpTransportType = 'inmemory' | 'stdio' | 'http';

export type McpConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error'
  | 'unconfigured';

export interface McpServerConfig {
  id: string;
  name: string;
  description: string;
  transport: McpTransportType;
  enabled: boolean;
  configured: boolean;
  statusReason?: string;
  /** Optional allowlist of tool names permitted on this server. If omitted, all server tools are allowed. */
  allowedTools?: string[];
  timeoutMs?: number;
  maxRetries?: number;
  /** Stdio transport options (never exposed in API responses) */
  command?: string;
  args?: string[];
  /** Streamable HTTP transport URL */
  url?: string;
}

export interface McpSanitizedServerView {
  id: string;
  name: string;
  description: string;
  transport: McpTransportType;
  enabled: boolean;
  configured: boolean;
  status: McpConnectionStatus;
  statusReason?: string;
  toolCount: number;
  lastConnectedAt?: string;
  lastError?: string;
}

export interface McpDiscoveredTool {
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
