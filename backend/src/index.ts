import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { attachOptionalAuth } from './middleware/auth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { authRouter } from './routes/auth.js';
import { discoverRouter } from './routes/discover.js';
import { healthRouter } from './routes/health.js';
import { insightsRouter } from './routes/insights.js';
import { keywordIntelligenceRouter } from './routes/keyword-intelligence.js';
import { mcpRouter } from './routes/mcp.js';
import { projectsRouter } from './routes/projects.js';
import { trendsRouter } from './routes/trends.js';
import { workspaceRouter } from './routes/workspace.js';
import { initializeMcpRegistry } from './services/mcp/registry.js';

const app = express();

app.use(helmet());
app.use(
  cors({
    origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()),
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));

app.use(
  rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.RATE_LIMIT_MAX_REQUESTS,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

app.use(attachOptionalAuth);

app.use('/api/health', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/projects', projectsRouter);
app.use('/api/discover', discoverRouter);
app.use('/api/trends', trendsRouter);
app.use('/api/insights', insightsRouter);
app.use('/api/keyword-intelligence', keywordIntelligenceRouter);
app.use('/api/workspace', workspaceRouter);
app.use('/api/mcp', mcpRouter);

app.use(errorHandler);

initializeMcpRegistry().catch((err) => {
  logger.warn('MCP registry initialization failed', {
    error: err instanceof Error ? err.message : String(err),
  });
});

app.listen(env.PORT, () => {
  logger.info(`TRENX backend listening on http://localhost:${env.PORT}`, {
    env: env.NODE_ENV,
    aiProvider: env.AI_PROVIDER,
  });
});

