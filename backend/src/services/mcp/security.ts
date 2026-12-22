import { z } from 'zod';
import { AppError } from '../../middleware/errorHandler.js';
import { validatePublicHttpUrl } from '../scraper/urlExtractor.js';

export const ServerIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9-_]*$/, 'Invalid MCP server ID format');

export const ToolNameSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/, 'Invalid MCP tool name format');

export const ExecuteToolBodySchema = z.object({
  arguments: z.record(z.unknown()).optional().default({}),
  serverId: ServerIdSchema.optional(),
});

const ALLOWED_STDIO_BINARIES = new Set(['node', 'npx', 'python', 'python3', 'uvx']);
const FORBIDDEN_SHELL_METACHARS = /[;&|`$><\r\n]/;
const MAX_UNTRUSTED_OUTPUT_BYTES = 512 * 1024;

export function validateStdioCommand(command: string, args: string[] = []): void {
  const baseName = command.trim().split(/[\\/]/).pop()?.toLowerCase() ?? '';
  if (!ALLOWED_STDIO_BINARIES.has(baseName)) {
    throw new AppError(
      `Stdio binary "${baseName}" is not permitted by MCP security policy.`,
      403
    );
  }
  if (FORBIDDEN_SHELL_METACHARS.test(command)) {
    throw new AppError('Stdio command contains forbidden shell metacharacters.', 400);
  }
  for (const arg of args) {
    if (FORBIDDEN_SHELL_METACHARS.test(arg)) {
      throw new AppError('Stdio argument contains forbidden shell metacharacters.', 400);
    }
  }
}

export function validateHttpServerUrl(url: string): URL {
  return validatePublicHttpUrl(url);
}

/**
 * Sanitizes untrusted external MCP tool responses to prevent oversized payloads
 * and strips ASCII control characters from text fields.
 */
export function sanitizeUntrustedMcpContent(content: unknown): unknown {
  const sanitizeString = (str: string) =>
    str.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').slice(0, 100_000);

  const walk = (val: unknown, depth = 0): unknown => {
    if (depth > 10) return '[truncated]';
    if (typeof val === 'string') return sanitizeString(val);
    if (Array.isArray(val)) return val.slice(0, 200).map((item) => walk(item, depth + 1));
    if (val && typeof val === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        out[k] = walk(v, depth + 1);
      }
      return out;
    }
    return val;
  };

  const sanitized = walk(content);
  const serialized = JSON.stringify(sanitized);
  if (serialized && serialized.length > MAX_UNTRUSTED_OUTPUT_BYTES) {
    return {
      truncated: true,
      message: 'External MCP response exceeded maximum allowed payload size.',
      preview: serialized.slice(0, 4096),
    };
  }
  return sanitized;
}
