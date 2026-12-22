import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Play,
  Plug,
  Power,
  PowerOff,
  RefreshCw,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import type {
  McpConnectionStatus,
  McpExecutionResult,
  McpServerView,
  McpStatusResponse,
  McpToolView,
} from '../types';
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorBanner,
  Select,
  Skeleton,
  Textarea,
} from '../components/ui';

interface ExecutionHistoryItem {
  id: string;
  toolName: string;
  serverName: string;
  timestamp: string;
  durationMs: number;
  success: boolean;
  errorDetail?: string;
}

const STATUS_BADGE: Record<
  McpConnectionStatus,
  { label: string; variant: 'success' | 'default' | 'warning' | 'danger' | 'accent' }
> = {
  connected: { label: 'Connected', variant: 'success' },
  disconnected: { label: 'Disconnected', variant: 'default' },
  unconfigured: { label: 'Unconfigured', variant: 'warning' },
  error: { label: 'Failed', variant: 'danger' },
  connecting: { label: 'Connecting', variant: 'accent' },
};

const MUTATING_TOOL_PATTERN = /(create|update|delete|write|save|modify|post|remove|set)/i;

function buildDefaultArgsTemplate(schema: Record<string, unknown>): string {
  const props = (schema?.properties ?? {}) as Record<string, Record<string, unknown>>;
  const sample: Record<string, unknown> = {};
  for (const [key, def] of Object.entries(props)) {
    if (def.default !== undefined) {
      sample[key] = def.default;
    } else if (def.type === 'array') {
      sample[key] = [];
    } else if (def.type === 'number' || def.type === 'integer') {
      sample[key] = 0;
    } else if (def.type === 'boolean') {
      sample[key] = false;
    } else {
      sample[key] = '';
    }
  }
  return JSON.stringify(sample, null, 2);
}

export const IntegrationsPage: React.FC = () => {
  const { user, role } = useAuth();
  const canManageServers = Boolean(user && (role === 'owner' || role === 'admin'));
  const [statusData, setStatusData] = useState<McpStatusResponse | null>(null);
  const [tools, setTools] = useState<McpToolView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionServerId, setActionServerId] = useState<string | null>(null);

  const [selectedServerId, setSelectedServerId] = useState<string>('all');
  const [selectedToolName, setSelectedToolName] = useState<string>('');
  const [argsJson, setArgsJson] = useState<string>('{}');
  const [argsError, setArgsError] = useState<string | null>(null);
  const [executing, setExecuting] = useState(false);
  const [execResult, setExecResult] = useState<McpExecutionResult | null>(null);
  const [execError, setExecError] = useState<string | null>(null);
  const [confirmPending, setConfirmPending] = useState(false);

  const [history, setHistory] = useState<ExecutionHistoryItem[]>([]);

  const loadMcpState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statusRes, toolsRes] = await Promise.all([
        apiRequest<McpStatusResponse>('/mcp/status'),
        apiRequest<{ tools: McpToolView[] }>('/mcp/tools'),
      ]);
      setStatusData(statusRes);
      setTools(toolsRes.tools);
      if (toolsRes.tools.length > 0 && !selectedToolName) {
        const first = toolsRes.tools[0];
        setSelectedToolName(first.namespacedName);
        setArgsJson(buildDefaultArgsTemplate(first.inputSchema));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load MCP integration status.');
    } finally {
      setLoading(false);
    }
  }, [selectedToolName]);

  useEffect(() => {
    loadMcpState();
  }, [loadMcpState]);

  const servers = statusData?.servers ?? [];
  const summaryCounts = useMemo(() => {
    const total = servers.length;
    const connected = servers.filter((s) => s.status === 'connected').length;
    const disconnected = servers.filter((s) => s.status === 'disconnected').length;
    const unconfigured = servers.filter((s) => s.status === 'unconfigured').length;
    const failed = servers.filter((s) => s.status === 'error').length;
    return { total, connected, disconnected, unconfigured, failed };
  }, [servers]);

  const filteredTools = useMemo(() => {
    if (selectedServerId === 'all') return tools;
    return tools.filter((t) => t.serverId === selectedServerId);
  }, [tools, selectedServerId]);

  const activeTool = useMemo(
    () => tools.find((t) => t.namespacedName === selectedToolName) ?? null,
    [tools, selectedToolName]
  );

  const handleSelectTool = (namespacedName: string) => {
    setSelectedToolName(namespacedName);
    setExecResult(null);
    setExecError(null);
    setArgsError(null);
    setConfirmPending(false);
    const found = tools.find((t) => t.namespacedName === namespacedName);
    if (found) {
      setArgsJson(buildDefaultArgsTemplate(found.inputSchema));
    }
  };

  const handleToggleConnection = async (server: McpServerView) => {
    setActionServerId(server.id);
    setError(null);
    try {
      const action = server.status === 'connected' ? 'disconnect' : 'connect';
      await apiRequest(`/mcp/servers/${encodeURIComponent(server.id)}/${action}`, {
        method: 'POST',
      });
      await loadMcpState();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Failed to change connection state for ${server.name}.`
      );
    } finally {
      setActionServerId(null);
    }
  };

  const runToolExecution = async (bypassConfirm = false) => {
    if (!activeTool) return;
    setArgsError(null);
    setExecError(null);
    setExecResult(null);

    let parsedArgs: Record<string, unknown>;
    try {
      const raw = JSON.parse(argsJson || '{}');
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        setArgsError('Arguments must be a valid JSON object.');
        return;
      }
      parsedArgs = raw as Record<string, unknown>;
    } catch {
      setArgsError('Invalid JSON syntax in tool arguments.');
      return;
    }

    const isMutating =
      MUTATING_TOOL_PATTERN.test(activeTool.name) ||
      MUTATING_TOOL_PATTERN.test(activeTool.description ?? '');
    if (isMutating && !bypassConfirm) {
      setConfirmPending(true);
      return;
    }

    setConfirmPending(false);
    setExecuting(true);
    const started = performance.now();
    const serverName =
      servers.find((s) => s.id === activeTool.serverId)?.name ?? activeTool.serverId;

    try {
      const res = await apiRequest<McpExecutionResult>(
        `/mcp/tools/${encodeURIComponent(activeTool.namespacedName)}/execute`,
        {
          method: 'POST',
          body: JSON.stringify({
            serverId: activeTool.serverId,
            arguments: parsedArgs,
          }),
        }
      );
      setExecResult(res);
      setHistory((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          toolName: res.tool,
          serverName,
          timestamp: res.executedAt,
          durationMs: res.durationMs,
          success: !res.isError,
          ...(res.isError ? { errorDetail: JSON.stringify(res.content) } : {}),
        },
        ...prev,
      ]);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Tool execution failed.';
      setExecError(message);
      setHistory((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          toolName: activeTool.namespacedName,
          serverName,
          timestamp: new Date().toISOString(),
          durationMs: Math.round(performance.now() - started),
          success: false,
          errorDetail: message,
        },
        ...prev,
      ]);
    } finally {
      setExecuting(false);
    }
  };

  const metricCards = [
    { label: 'Total Integrations', value: summaryCounts.total, tone: 'text-white' },
    { label: 'Connected', value: summaryCounts.connected, tone: 'text-lime-400' },
    { label: 'Disconnected', value: summaryCounts.disconnected, tone: 'text-gray-300' },
    { label: 'Unconfigured', value: summaryCounts.unconfigured, tone: 'text-amber-400' },
    { label: 'Failed', value: summaryCounts.failed, tone: 'text-red-400' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-white">
              MCP Integration Control Center
            </h1>
            <span className="inline-flex items-center gap-1 rounded border border-lime-400/30 bg-lime-400/10 px-2 py-0.5 text-[11px] font-medium text-lime-300">
              <span className="h-1.5 w-1.5 rounded-full bg-lime-400" />
              Live Registry
            </span>
          </div>
          <p className="text-xs text-gray-400">
            Monitor Model Context Protocol servers, inspect schemas, and run controlled tool calls.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={loadMcpState}
          isLoading={loading}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
        >
          Refresh Status
        </Button>
      </div>

      {user ? (
        <div className="flex items-center justify-between gap-2.5 rounded-lg border border-[#1F2430] bg-[#101218] px-4 py-2.5 text-xs text-gray-300">
          <span>
            Authenticated as <strong className="text-white">{user.email}</strong>
          </span>
          <Badge variant="accent">Role: {role}</Badge>
        </div>
      ) : (
        <div className="flex items-center gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            Read-only telemetry is visible. Connecting, disconnecting, and executing MCP tools
            require backend authentication via{' '}
            <a href="/settings" className="underline hover:text-white">
              Settings &amp; Auth
            </a>
            .
          </span>
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={loadMcpState} />}

      {/* 2. Summary Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {metricCards.map((m) => (
          <Card key={m.label} padding="sm">
            <span className="text-xs font-medium text-gray-400">{m.label}</span>
            {loading ? (
              <Skeleton className="mt-2 h-7 w-12" />
            ) : (
              <div className={`mt-1.5 text-2xl font-semibold tabular-nums ${m.tone}`}>
                {m.value}
              </div>
            )}
          </Card>
        ))}
      </div>

      {/* 3. Integration Cards */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-100">Registered MCP Servers</h2>
          <span className="font-mono text-[11px] text-gray-500">
            {statusData?.totalTools ?? 0} tools discovered
          </span>
        </div>

        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <Skeleton className="h-40" />
            <Skeleton className="h-40" />
            <Skeleton className="h-40" />
          </div>
        ) : servers.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {servers.map((srv) => {
              const badge = STATUS_BADGE[srv.status];
              const isConnected = srv.status === 'connected';
              const isUnconfigured = srv.status === 'unconfigured';

              return (
                <Card key={srv.id} className="flex flex-col justify-between gap-4">
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Plug className="h-4 w-4 text-lime-400" />
                        <h3 className="text-sm font-semibold text-white">{srv.name}</h3>
                      </div>
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                    </div>

                    <p className="text-xs leading-relaxed text-gray-400">{srv.description}</p>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-500">
                      <span className="rounded border border-[#252B3B] bg-[#0B0D13] px-2 py-0.5 font-mono">
                        {srv.transport}
                      </span>
                      <span className="font-mono tabular-nums">{srv.toolCount} tools</span>
                    </div>

                    {srv.statusReason && (
                      <p className="rounded border border-amber-500/20 bg-amber-500/5 px-2.5 py-1.5 text-[11px] text-amber-300">
                        {srv.statusReason}
                      </p>
                    )}
                    {srv.lastError && (
                      <p className="rounded border border-red-500/20 bg-red-500/5 px-2.5 py-1.5 text-[11px] text-red-300">
                        {srv.lastError}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-[#1F2430] pt-3">
                    <span className="font-mono text-[10px] text-gray-500">
                      {srv.lastConnectedAt
                        ? `Connected ${new Date(srv.lastConnectedAt).toLocaleTimeString()}`
                        : srv.id}
                    </span>
                    <Button
                      size="sm"
                      variant={isConnected ? 'secondary' : 'primary'}
                      disabled={isUnconfigured || !srv.enabled || (Boolean(user) && !canManageServers)}
                      title={
                        user && !canManageServers
                          ? 'Requires owner or admin role'
                          : undefined
                      }
                      isLoading={actionServerId === srv.id}
                      onClick={() => handleToggleConnection(srv)}
                      leftIcon={
                        isConnected ? (
                          <PowerOff className="h-3.5 w-3.5" />
                        ) : (
                          <Power className="h-3.5 w-3.5" />
                        )
                      }
                    >
                      {isConnected ? 'Disconnect' : 'Connect'}
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        ) : (
          <EmptyState
            icon={<Plug className="h-5 w-5" />}
            title="No MCP servers registered"
            description="Ensure the TRENX Express backend is running on port 4000."
          />
        )}
      </div>

      {/* 4. Tool Explorer */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>MCP Tool Explorer</CardTitle>
            <CardDescription>
              Inspect discovered tool schemas and execute permitted tools through the backend
            </CardDescription>
          </div>
          <Wrench className="h-4 w-4 text-lime-400" />
        </CardHeader>

        {tools.length > 0 ? (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-5">
              <Select
                label="Filter by MCP Server"
                value={selectedServerId}
                onChange={(e) => {
                  const next = e.target.value;
                  setSelectedServerId(next);
                  const firstMatch =
                    next === 'all' ? tools[0] : tools.find((t) => t.serverId === next);
                  if (firstMatch) handleSelectTool(firstMatch.namespacedName);
                }}
                options={[
                  { value: 'all', label: `All Connected Servers (${tools.length} tools)` },
                  ...servers
                    .filter((s) => s.toolCount > 0)
                    .map((s) => ({ value: s.id, label: `${s.name} (${s.toolCount})` })),
                ]}
              />

              <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
                {filteredTools.map((tool) => {
                  const active = tool.namespacedName === selectedToolName;
                  return (
                    <button
                      key={tool.namespacedName}
                      type="button"
                      onClick={() => handleSelectTool(tool.namespacedName)}
                      className={`w-full rounded-md border px-3 py-2.5 text-left transition-colors ${
                        active
                          ? 'border-lime-400/40 bg-lime-400/10 text-white'
                          : 'border-[#1F2430] bg-[#0B0D13] text-gray-300 hover:border-[#2E3545]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-medium">{tool.name}</span>
                        <Badge variant="default">{tool.serverId}</Badge>
                      </div>
                      {tool.description && (
                        <p className="mt-1 line-clamp-2 text-[11px] text-gray-400">
                          {tool.description}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-4 lg:col-span-7">
              {activeTool ? (
                <>
                  <div className="rounded-md border border-[#1F2430] bg-[#0B0D13] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-lime-300">
                        {activeTool.namespacedName}
                      </span>
                      <Badge variant="accent">{activeTool.serverId}</Badge>
                    </div>
                    {activeTool.description && (
                      <p className="mt-1 text-xs text-gray-400">{activeTool.description}</p>
                    )}
                    <details className="mt-2.5">
                      <summary className="cursor-pointer text-[11px] font-medium text-gray-300 hover:text-white">
                        View Input Schema (JSON)
                      </summary>
                      <pre className="mt-2 max-h-40 overflow-auto rounded border border-[#1F2430] bg-[#090A0F] p-2.5 font-mono text-[11px] text-gray-300">
                        {JSON.stringify(activeTool.inputSchema, null, 2)}
                      </pre>
                    </details>
                  </div>

                  <Textarea
                    label="Tool Arguments (JSON)"
                    rows={6}
                    className="font-mono text-xs"
                    value={argsJson}
                    onChange={(e) => {
                      setArgsJson(e.target.value);
                      setConfirmPending(false);
                    }}
                    error={argsError ?? undefined}
                  />

                  {confirmPending && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-200">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                        <span>
                          This tool may modify or analyze external data. Confirm execution?
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setConfirmPending(false)}
                        >
                          Cancel
                        </Button>
                        <Button size="sm" onClick={() => runToolExecution(true)}>
                          Confirm &amp; Execute
                        </Button>
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <Button
                      type="button"
                      isLoading={executing}
                      onClick={() => runToolExecution(false)}
                      leftIcon={<Play className="h-3.5 w-3.5" />}
                    >
                      Execute Tool
                    </Button>
                  </div>

                  {execError && <ErrorBanner title="Execution failed" message={execError} />}

                  {execResult && (
                    <div className="rounded-md border border-[#1F2430] bg-[#0B0D13] p-3">
                      <div className="mb-2 flex items-center justify-between text-xs">
                        <span className="font-medium text-gray-200">Execution Output</span>
                        <div className="flex items-center gap-2 font-mono text-[11px] text-gray-400">
                          <Badge variant={execResult.isError ? 'danger' : 'success'}>
                            {execResult.status}
                          </Badge>
                          <span>{execResult.durationMs}ms</span>
                        </div>
                      </div>
                      <pre className="max-h-64 overflow-auto rounded border border-[#1F2430] bg-[#090A0F] p-3 font-mono text-[11px] text-gray-200">
                        {JSON.stringify(execResult.content, null, 2)}
                      </pre>
                    </div>
                  )}
                </>
              ) : (
                <EmptyState
                  title="Select a tool"
                  description="Choose a tool from the left panel to inspect its schema and run it."
                />
              )}
            </div>
          </div>
        ) : (
          <EmptyState
            title="No MCP tools available"
            description="Connect at least one configured MCP server above to discover and execute tools."
          />
        )}
      </Card>

      {/* 5. Execution History */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Execution History</CardTitle>
            <CardDescription>
              Session audit log of MCP tool invocations, latency, and errors
            </CardDescription>
          </div>
          <Activity className="h-4 w-4 text-gray-500" />
        </CardHeader>

        {history.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1F2430] text-gray-400">
                  <th className="py-2 pr-4 font-medium">Tool</th>
                  <th className="py-2 pr-4 font-medium">Server</th>
                  <th className="py-2 pr-4 font-medium">Timestamp</th>
                  <th className="py-2 pr-4 font-medium">Duration</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F2430]">
                {history.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 pr-4 font-mono text-gray-200">{item.toolName}</td>
                    <td className="py-2.5 pr-4 text-gray-300">{item.serverName}</td>
                    <td className="py-2.5 pr-4 font-mono text-[11px] text-gray-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {new Date(item.timestamp).toLocaleTimeString()}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-gray-300">
                      {item.durationMs}ms
                    </td>
                    <td className="py-2.5 pr-4">
                      {item.success ? (
                        <Badge variant="success">
                          <CheckCircle2 className="h-3 w-3" /> Success
                        </Badge>
                      ) : (
                        <Badge variant="danger">Failed</Badge>
                      )}
                    </td>
                    <td className="py-2.5 text-[11px] text-red-300">
                      {item.errorDetail ? (
                        <span className="line-clamp-2 max-w-xs">{item.errorDetail}</span>
                      ) : (
                        <span className="text-gray-500">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-gray-500">
            No tools executed in this session yet. Use the Tool Explorer above to run a tool.
          </p>
        )}
      </Card>
    </div>
  );
};
