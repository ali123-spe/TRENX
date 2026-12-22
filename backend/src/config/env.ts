import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendEnvPath = path.resolve(__dirname, '../../.env');
const rootEnvPath = path.resolve(__dirname, '../../../.env');

// Load backend/.env first, then root .env as fallback (never .env.example)
dotenv.config({ path: backendEnvPath });
dotenv.config({ path: rootEnvPath });

const trimStr = (v: unknown) => (typeof v === 'string' ? v.trim() : v);

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  SUPABASE_URL: z.preprocess(trimStr, z.string().optional().default('')),
  SUPABASE_ANON_KEY: z.preprocess(trimStr, z.string().optional().default('')),
  SUPABASE_SERVICE_ROLE_KEY: z.preprocess(trimStr, z.string().optional().default('')),
  TRENDS_SERVICE_URL: z.string().url().default('http://localhost:8001'),
  TRENDS_SERVICE_API_KEY: z.preprocess(trimStr, z.string().optional().default('')),
  AI_PROVIDER: z.preprocess(
    (v) => (typeof v === 'string' ? v.trim().toLowerCase() : v),
    z.enum(['openai', 'gemini', 'anthropic']).default('openai')
  ),
  AI_API_KEY: z.preprocess(trimStr, z.string().optional().default('')),
  AI_MODEL: z.preprocess(trimStr, z.string().default('gpt-4o-mini')),
  AI_BASE_URL: z.preprocess(trimStr, z.string().optional().default('')),
  CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(120),
});

export const env = envSchema.parse(process.env);
