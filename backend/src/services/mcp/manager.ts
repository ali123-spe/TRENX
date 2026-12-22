import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { logger } from '../../config/logger.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  sanitizeUntrustedMcpContent,
  ServerIdSchema,
  ToolNameSchema,
  validateHttpServerUrl,
  validateStdioCommand,
} from './security.js';
import type {
  McpConnectionStatus,
  McpDiscoveredTool,
  McpExecutionResult,
  McpSanitizedServerView,
  McpServerConfig,
} from './types.js';

export type InMemoryServerFactory = () => McpServer;

interface ManagedServerEntry {
  config: McpServerConfig;
  inMemoryFactory?: InMemoryServerFactory;
  status: McpConnectionStatus;
  client?: Client;
  clientTransport?: Transport;
  serverInstance?: McpServer;
  serverTransport?: Transport;
  tools: McpDiscoveredTool[];
  lastConnectedAt?: string;
  lastError?: string;
}

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_RETRIES = 1;

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new AppError(`${label} timed out after ${timeoutMs}ms.`, 504));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export class McpClientManager {
  private servers = new Map<string, ManagedServerEntry>();

  registerServer(config: McpServerConfig, inMemoryFactory?: InMemoryServerFactory): void {
    const id = ServerIdSchema.parse(config.id);
    if (config.transport === 'inmemory' && !inMemoryFactory && config.configured) {
      throw new AppError(`In-memory MCP server "${id}" requires a server factory.`, 400);
    }

    this.servers.set(id, {
      config: { ...config, id },
      inMemoryFactory,
      status: config.configured ? 'disconnected' : 'unconfigured',
      tools: [],
    });
  }

  hasServer(serverId: string): boolean {
    return this.servers.has(serverId);
  }

  listServers(): McpSanitizedServerView[] {
    return Array.from(this.servers.values()).map((entry) => ({
      id: entry.config.id,
      name: entry.config.name,
      description: entry.config.description,
      transport: entry.config.transport,
      enabled: entry.config.enabled,
      configured: entry.config.configured,
      status: entry.status,
      ...(entry.config.statusReason ? { statusReason: entry.config.statusReason } : {}),
      toolCount: entry.tools.length,
      ...(entry.lastConnectedAt ? { lastConnectedAt: entry.lastConnectedAt } : {}),
      ...(entry.lastError ? { lastError: entry.lastError } : {}),
    }));
  }

  getStatus() {
    const servers = this.listServers();
    const connectedCount = servers.filter((s) => s.status === 'connected').length;
    const unconfiguredCount = servers.filter((s) => s.status === 'unconfigured').length;
    const errorCount = servers.filter((s) => s.status === 'error').length;
    const totalTools = servers.reduce((sum, s) => sum + s.toolCount, 0);

    return {
      status: errorCount > 0 ? 'degraded' : 'ok',
      totalServers: servers.length,
      connectedServers: connectedCount,
      unconfiguredServers: unconfiguredCount,
      errorServers: errorCount,
      totalTools,
      servers,
    };
  }

  async connect(serverId: string): Promise<McpSanitizedServerView> {
    const id = ServerIdSchema.parse(serverId);
    const entry = this.servers.get(id);
    if (!entry) {
      throw new AppError(`MCP server "${id}" is not registered.`, 404);
    }
    if (!entry.config.enabled) {
      throw new AppError(`MCP server "${id}" is disabled.`, 403);
    }
    if (!entry.config.configured) {
      entry.status = 'unconfigured';
      throw new AppError(
        entry.config.statusReason || `MCP server "${id}" is not configured.`,
        503
      );
    }
    if (entry.status === 'connected' && entry.client) {
      return this.listServers().find((s) => s.id === id)!;
    }

    const timeoutMs = entry.config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const maxRetries = entry.config.maxRetries ?? DEFAULT_MAX_RETRIES;
    entry.status = 'connecting';
    entry.lastError = undefined;

    let lastErr: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        await this.connectOnce(entry, timeoutMs);
        entry.status = 'connected';
        entry.lastConnectedAt = new Date().toISOString();
        entry.lastError = undefined;
        logger.info('MCP server connected', { serverId: id, toolCount: entry.tools.length });
        return this.listServers().find((s) => s.id === id)!;
      } catch (err) {
        lastErr = err;
        await this.cleanupConnection(entry);
      }
    }

    entry.status = 'error';
    entry.lastError = lastErr instanceof Error ? lastErr.message : 'Connection failed';
    logger.warn('MCP server connection failed', { serverId: id, reason: entry.lastError });
    if (lastErr instanceof AppError) throw lastErr;
    throw new AppError(`Failed to connect to MCP server "${id}": ${entry.lastError}`, 502);
  }

  private async connectOnce(entry: ManagedServerEntry, timeoutMs: number): Promise<void> {
    const client = new Client(
      { name: 'trenx-mcp-client', version: '1.0.0' },
      { capabilities: {} }
    );

    if (entry.config.transport === 'inmemory') {
      if (!entry.inMemoryFactory) {
        throw new AppError(`Missing in-memory factory for "${entry.config.id}".`, 500);
      }
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const serverInstance = entry.inMemoryFactory();
      await withTimeout(serverInstance.connect(serverTransport), timeoutMs, 'MCP server bind');
      await withTimeout(client.connect(clientTransport), timeoutMs, 'MCP client connect');
      entry.serverInstance = serverInstance;
      entry.serverTransport = serverTransport;
      entry.clientTransport = clientTransport;
    } else if (entry.config.transport === 'stdio') {
      if (!entry.config.command) {
        throw new AppError(`Stdio command missing for "${entry.config.id}".`, 400);
      }
      validateStdioCommand(entry.config.command, entry.config.args);
      const transport = new StdioClientTransport({
        command: entry.config.command,
        args: entry.config.args ?? [],
      });
      await withTimeout(client.connect(transport), timeoutMs, 'MCP stdio connect');
      entry.clientTransport = transport;
    } else if (entry.config.transport === 'http') {
      if (!entry.config.url) {
        throw new AppError(`HTTP URL missing for "${entry.config.id}".`, 400);
      }
      const parsedUrl = validateHttpServerUrl(entry.config.url);
      const transport = new StreamableHTTPClientTransport(parsedUrl);
      await withTimeout(client.connect(transport), timeoutMs, 'MCP HTTP connect');
      entry.clientTransport = transport;
    }

    entry.client = client;
    const listed = await withTimeout(client.listTools(), timeoutMs, 'MCP listTools');
    const allowlist = entry.config.allowedTools ? new Set(entry.config.allowedTools) : null;

    entry.tools = (listed.tools ?? [])
      .filter((tool) => !allowlist || allowlist.has(tool.name))
      .map((tool) => ({
        namespacedName: `${entry.config.id}:${tool.name}`,
        serverId: entry.config.id,
        name: tool.name,
        description: tool.description,
        inputSchema: (tool.inputSchema as Record<string, unknown>) ?? { type: 'object' },
      }));
  }

  private async cleanupConnection(entry: ManagedServerEntry): Promise<void> {
    try {
      await entry.client?.close();
    } catch {
      // ignore close errors
    }
    try {
      await entry.serverInstance?.close();
    } catch {
      // ignore close errors
    }
    entry.client = undefined;
    entry.clientTransport = undefined;
    entry.serverInstance = undefined;
    entry.serverTransport = undefined;
    entry.tools = [];
  }

  async disconnect(serverId: string): Promise<McpSanitizedServerView> {
    const id = ServerIdSchema.parse(serverId);
    const entry = this.servers.get(id);
    if (!entry) {
      throw new AppError(`MCP server "${id}" is not registered.`, 404);
    }
    await this.cleanupConnection(entry);
    entry.status = entry.config.configured ? 'disconnected' : 'unconfigured';
    entry.lastError = undefined;
    logger.info('MCP server disconnected', { serverId: id });
    return this.listServers().find((s) => s.id === id)!;
  }

  async disconnectAll(): Promise<void> {
    for (const id of this.servers.keys()) {
      await this.disconnect(id);
    }
  }

  listTools(serverId?: string): McpDiscoveredTool[] {
    if (serverId) {
      const id = ServerIdSchema.parse(serverId);
      const entry = this.servers.get(id);
      if (!entry) throw new AppError(`MCP server "${id}" is not registered.`, 404);
      return entry.tools;
    }
    return Array.from(this.servers.values()).flatMap((e) => e.tools);
  }

  async executeTool(
    toolIdentifier: string,
    args: Record<string, unknown> = {},
    preferredServerId?: string
  ): Promise<McpExecutionResult> {
    const cleanName = ToolNameSchema.parse(toolIdentifier);
    const started = Date.now();

    let resolvedServerId = preferredServerId ? ServerIdSchema.parse(preferredServerId) : undefined;
    let rawToolName = cleanName;

    if (cleanName.includes(':')) {
      const [prefix, rest] = cleanName.split(':', 2);
      if (prefix && rest) {
        resolvedServerId = prefix;
        rawToolName = rest;
      }
    }

    let entry: ManagedServerEntry | undefined;
    if (resolvedServerId) {
      entry = this.servers.get(resolvedServerId);
      if (!entry) {
        throw new AppError(`MCP server "${resolvedServerId}" is not registered.`, 404);
      }
    } else {
      const matches = Array.from(this.servers.values()).filter(
        (e) => e.status === 'connected' && e.tools.some((t) => t.name === rawToolName)
      );
      if (matches.length === 0) {
        throw new AppError(`MCP tool "${rawToolName}" is not available on any connected server.`, 404);
      }
      if (matches.length > 1) {
        throw new AppError(
          `MCP tool "${rawToolName}" is ambiguous across multiple servers; specify serverId or "serverId:toolName".`,
          400
        );
      }
      entry = matches[0];
    }

    if (entry.status !== 'connected' || !entry.client) {
      throw new AppError(`MCP server "${entry.config.id}" is not connected.`, 503);
    }

    if (entry.config.allowedTools && !entry.config.allowedTools.includes(rawToolName)) {
      throw new AppError(
        `Execution of tool "${rawToolName}" is restricted on server "${entry.config.id}".`,
        403
      );
    }

    const discovered = entry.tools.find((t) => t.name === rawToolName);
    if (!discovered) {
      throw new AppError(
        `Tool "${rawToolName}" is not registered on MCP server "${entry.config.id}".`,
        404
      );
    }

    const timeoutMs = entry.config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const rawResult = await withTimeout(
      entry.client.callTool({ name: rawToolName, arguments: args }),
      timeoutMs,
      `MCP tool "${rawToolName}"`
    );

    const sanitizedContent = sanitizeUntrustedMcpContent(rawResult.content ?? rawResult);
    const isError = Boolean(rawResult.isError);

    return {
      tool: discovered.namespacedName,
      serverId: entry.config.id,
      status: isError ? 'error' : 'ok',
      executedAt: new Date().toISOString(),
      durationMs: Date.now() - started,
      isError,
      content: sanitizedContent,
    };
  }
}
