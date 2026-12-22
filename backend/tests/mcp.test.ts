import assert from 'node:assert/strict';
import test from 'node:test';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { McpClientManager } from '../src/services/mcp/manager.js';
import {
  ExecuteToolBodySchema,
  sanitizeUntrustedMcpContent,
  ServerIdSchema,
  ToolNameSchema,
  validateStdioCommand,
} from '../src/services/mcp/security.js';
import { createTrendsMcpServer } from '../src/services/mcp/servers/trenxTools.js';

function createMockMcpServer() {
  const server = new McpServer({ name: 'mock-seo-server', version: '1.0.0' });

  server.registerTool(
    'echo_seo',
    {
      title: 'Echo SEO Tool',
      description: 'Deterministic mock tool for testing MCP execution.',
      inputSchema: {
        keyword: z.string().min(1),
      },
    },
    async ({ keyword }) => ({
      content: [{ type: 'text', text: JSON.stringify({ keyword, ok: true }) }],
    })
  );

  server.registerTool(
    'slow_tool',
    {
      title: 'Slow Tool',
      description: 'Simulates a slow upstream tool that exceeds timeout.',
      inputSchema: {
        delayMs: z.number().int().positive().default(500),
      },
    },
    async ({ delayMs }) => {
      await new Promise((r) => setTimeout(r, delayMs));
      return { content: [{ type: 'text', text: 'completed' }] };
    }
  );

  server.registerTool(
    'restricted_admin_tool',
    {
      title: 'Restricted Tool',
      description: 'Tool omitted from allowedTools list.',
      inputSchema: {},
    },
    async () => ({
      content: [{ type: 'text', text: 'should-never-run' }],
    })
  );

  return server;
}

test('MCP manager initialization, registration, connect, tool discovery, execution, and disconnect', async () => {
  const manager = new McpClientManager();
  manager.registerServer(
    {
      id: 'mock-seo',
      name: 'Mock SEO Server',
      description: 'Mock in-memory MCP server',
      transport: 'inmemory',
      enabled: true,
      configured: true,
      allowedTools: ['echo_seo', 'slow_tool'],
      timeoutMs: 2000,
    },
    createMockMcpServer
  );

  const initial = manager.listServers();
  assert.equal(initial.length, 1);
  assert.equal(initial[0].status, 'disconnected');

  const connected = await manager.connect('mock-seo');
  assert.equal(connected.status, 'connected');
  assert.equal(connected.toolCount, 2);

  const tools = manager.listTools('mock-seo');
  assert.deepEqual(
    tools.map((t) => t.name).sort(),
    ['echo_seo', 'slow_tool']
  );

  const execResult = await manager.executeTool('mock-seo:echo_seo', { keyword: 'technical seo' });
  assert.equal(execResult.status, 'ok');
  assert.equal(execResult.isError, false);
  assert.equal(execResult.serverId, 'mock-seo');
  assert.ok(JSON.stringify(execResult.content).includes('technical seo'));

  const disconnected = await manager.disconnect('mock-seo');
  assert.equal(disconnected.status, 'disconnected');
  assert.equal(disconnected.toolCount, 0);
});

test('MCP manager blocks restricted tools not in allowedTools', async () => {
  const manager = new McpClientManager();
  manager.registerServer(
    {
      id: 'mock-restricted',
      name: 'Mock Restricted',
      description: 'Allowlist enforcement test',
      transport: 'inmemory',
      enabled: true,
      configured: true,
      allowedTools: ['echo_seo'],
    },
    createMockMcpServer
  );

  await manager.connect('mock-restricted');
  await assert.rejects(
    () => manager.executeTool('mock-restricted:restricted_admin_tool', {}),
    /restricted/i
  );
  await manager.disconnectAll();
});

test('MCP manager handles tool execution timeouts cleanly', async () => {
  const manager = new McpClientManager();
  manager.registerServer(
    {
      id: 'mock-timeout',
      name: 'Mock Timeout',
      description: 'Timeout test',
      transport: 'inmemory',
      enabled: true,
      configured: true,
      allowedTools: ['slow_tool'],
      timeoutMs: 80,
    },
    createMockMcpServer
  );

  await manager.connect('mock-timeout');
  await assert.rejects(
    () => manager.executeTool('mock-timeout:slow_tool', { delayMs: 400 }),
    /timed out/i
  );
  await manager.disconnectAll();
});

test('MCP manager reports unconfigured and disconnected servers as unavailable', async () => {
  const manager = new McpClientManager();
  manager.registerServer({
    id: 'google-search-console',
    name: 'Google Search Console',
    description: 'Unconfigured OAuth server',
    transport: 'http',
    enabled: true,
    configured: false,
    statusReason: 'OAuth not configured',
  });

  manager.registerServer(
    {
      id: 'mock-offline',
      name: 'Offline Server',
      description: 'Disconnected server',
      transport: 'inmemory',
      enabled: true,
      configured: true,
    },
    createMockMcpServer
  );

  await assert.rejects(() => manager.connect('google-search-console'), /OAuth not configured/);
  await assert.rejects(
    () => manager.executeTool('mock-offline:echo_seo', { keyword: 'seo' }),
    /not connected/i
  );

  const status = manager.getStatus();
  assert.equal(status.unconfiguredServers, 1);
  assert.equal(status.totalServers, 2);
});

test('MCP security validators reject invalid inputs and unsafe stdio commands', () => {
  assert.throws(() => ServerIdSchema.parse('../etc/passwd'));
  assert.throws(() => ToolNameSchema.parse('tool;rm -rf /'));
  assert.throws(() => ExecuteToolBodySchema.parse({ arguments: 'not-an-object' }));

  assert.throws(() => validateStdioCommand('bash', ['-c', 'whoami']), /not permitted/i);
  assert.throws(() => validateStdioCommand('node', ['index.js; rm -rf /']), /metacharacters/i);
  assert.doesNotThrow(() => validateStdioCommand('node', ['server.js']));

  const cleaned = sanitizeUntrustedMcpContent({ text: 'hello\x00world\x07' }) as { text: string };
  assert.equal(cleaned.text, 'helloworld');
});

test('TRENX Trends MCP server registers all 5 Trends tools and handles unavailable Python service gracefully', async () => {
  const manager = new McpClientManager();
  manager.registerServer(
    {
      id: 'trenx-trends',
      name: 'TRENX Trends',
      description: 'Trends MCP server',
      transport: 'inmemory',
      enabled: true,
      configured: true,
      timeoutMs: 20000,
    },
    createTrendsMcpServer
  );

  await manager.connect('trenx-trends');
  const tools = manager.listTools('trenx-trends').map((t) => t.name);
  assert.deepEqual(tools.sort(), [
    'trends_compare_keywords',
    'trends_interest_by_region',
    'trends_interest_over_time',
    'trends_related_queries',
    'trends_related_topics',
  ]);

  // Execute tool: either succeeds if local trends-service is running, or returns MCP tool error/unavailable cleanly without crashing
  const res = await manager.executeTool('trenx-trends:trends_interest_over_time', {
    keyword: 'technical seo',
    timeframe: 'today 12-m',
    geo: 'US',
  });
  assert.equal(res.serverId, 'trenx-trends');
  assert.ok(res.executedAt);

  await manager.disconnectAll();
});
