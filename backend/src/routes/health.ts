import { Router } from 'express';
import { env } from '../config/env.js';
import { isSupabaseConfigured } from '../services/supabase/client.js';
import { trendsClient } from '../services/trends/trendsClient.js';

export const healthRouter = Router();

healthRouter.get('/', async (_req, res) => {
  let trendsStatus: { status: string; provider?: string } = { status: 'unreachable' };
  try {
    trendsStatus = await trendsClient.getHealth();
  } catch {
    trendsStatus = { status: 'unreachable' };
  }

  res.json({
    status: 'ok',
    service: 'trenx-backend',
    timestamp: new Date().toISOString(),
    integrations: {
      supabaseConfigured: isSupabaseConfigured(),
      aiProvider: env.AI_PROVIDER,
      aiConfigured: Boolean(env.AI_API_KEY && !env.AI_API_KEY.includes('your-ai-provider-api-key')),
      trendsService: trendsStatus,
    },
  });
});
