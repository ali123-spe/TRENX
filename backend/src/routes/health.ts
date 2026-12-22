import { Router } from 'express';
import { getAIProvidersHealth } from '../services/ai/providers.js';
import { isSupabaseConfigured } from '../services/supabase/client.js';
import { trendsClient } from '../services/trends/trendsClient.js';

export const healthRouter = Router();

healthRouter.get('/', async (_req, res) => {
  let trendsStatus: Record<string, unknown> = { status: 'unreachable' };
  try {
    trendsStatus = await trendsClient.getHealth();
  } catch {
    trendsStatus = { status: 'unreachable' };
  }

  const aiHealth = getAIProvidersHealth();

  res.json({
    status: 'ok',
    service: 'trenx-backend',
    timestamp: new Date().toISOString(),
    integrations: {
      supabaseConfigured: isSupabaseConfigured(),
      aiProvider: aiHealth.primary,
      aiConfigured: aiHealth.anyConfigured,
      aiProviders: aiHealth,
      trendsService: trendsStatus,
    },
  });
});
