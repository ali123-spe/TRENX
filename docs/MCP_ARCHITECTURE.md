# TRENX MCP Architecture

TRENX uses the official `@modelcontextprotocol/sdk` (v1.32.3) to provide a modular, provider-independent Model Context Protocol (MCP) foundation inside the Express backend.

---

## 1. Design Principles
- **AI-Provider Independence:** MCP client orchestration, server registration, tool discovery, and tool execution have zero dependency on OpenAI, Gemini, or Anthropic SDKs/APIs.
- **Reuse, Not Duplication:** TRENX MCP servers wrap existing backend services (`trendsClient`, `extractTextFromUrl`, `createAIProvider`) rather than duplicating business logic.
- **Non-Breaking Coexistence:** Direct REST routes (`/api/discover`, `/api/trends/*`, `/api/insights`) continue operating unchanged alongside `/api/mcp/*`.

---

## 2. Core Components (`backend/src/services/mcp/`)

| File | Responsibility |
| :--- | :--- |
| `types.ts` | Server configuration, sanitized server views, discovered tool metadata, execution result types. |
| `security.ts` | Zod input validators, stdio binary allowlist, shell metacharacter blocking, HTTP SSRF validation, untrusted output sanitization. |
| `manager.ts` | `McpClientManager` managing multiple servers across `inmemory`, `stdio`, and `http` transports with timeouts, retries, allowlist checks, and status tracking. |
| `servers/trenxTools.ts` | Built-in `McpServer` factories for `trenx-trends`, `trenx-keywords`, and `trenx-website`. |
| `registry.ts` | Registers TRENX built-in servers and unconfigured external placeholders (`google-search-console`, `google-analytics`). |

---

## 3. REST Endpoints (`backend/src/routes/mcp.ts`)
- `GET /api/mcp/servers` — Lists all registered servers and their connection status (never exposes credentials or commands).
- `GET /api/mcp/tools` — Lists discovered tools (optionally filtered by `?serverId=`).
- `GET /api/mcp/status` — Returns aggregate health and per-server counts.
- `POST /api/mcp/servers/:id/connect` — Auth-protected endpoint to connect a registered server.
- `POST /api/mcp/servers/:id/disconnect` — Auth-protected endpoint to disconnect a server.
- `POST /api/mcp/tools/:name/execute` — Auth-protected endpoint to execute a tool by namespaced (`serverId:toolName`) or unique name.
