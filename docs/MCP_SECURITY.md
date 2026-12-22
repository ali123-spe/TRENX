# TRENX MCP Security Model

1. **Authentication & Authorization:**
   - Mutating and execution endpoints (`POST /api/mcp/servers/:id/connect`, `POST /api/mcp/servers/:id/disconnect`, `POST /api/mcp/tools/:name/execute`) require a valid Supabase Bearer JWT via `requireAuth`.
2. **Server-Side Credential Isolation:**
   - All API keys, tokens, and internal service keys stay exclusively in backend environment variables.
   - `GET /api/mcp/servers` and `GET /api/mcp/status` return `McpSanitizedServerView` objects that omit `command`, `args`, `url`, and environment secrets.
3. **Input Validation:**
   - Server IDs, tool names, and execution argument payloads are validated with strict Zod schemas (`ServerIdSchema`, `ToolNameSchema`, `ExecuteToolBodySchema`).
4. **Arbitrary Shell Execution Prevention:**
   - `stdio` transports are restricted by `validateStdioCommand` to an explicit binary allowlist (`node`, `npx`, `python`, `python3`, `uvx`) and reject shell metacharacters (`; & | \` $ > < \r \n`).
5. **SSRF Protection:**
   - `http` MCP server URLs and `website_*` tools use `validatePublicHttpUrl`, blocking `http`/`https` non-compliant schemes, `localhost`, metadata hosts, and private/loopback/link-local IP ranges.
6. **Tool Allowlisting & Timeouts:**
   - Each registered server enforces an `allowedTools` allowlist and a per-server `timeoutMs` guard via `withTimeout`.
7. **Untrusted Output Sanitization:**
   - All external MCP tool responses pass through `sanitizeUntrustedMcpContent` to strip ASCII control characters, limit recursion depth, and cap payload size at 512 KB.
8. **Zero Secret Logging:**
   - Structured logs record `serverId`, `toolCount`, and error messages without logging API keys, tokens, or raw credentials.
