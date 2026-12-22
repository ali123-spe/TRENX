import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { mcpManager } from '../services/mcp/registry.js';
import {
  ExecuteToolBodySchema,
  ServerIdSchema,
  ToolNameSchema,
} from '../services/mcp/security.js';

export const mcpRouter = Router();

mcpRouter.get('/servers', (_req, res) => {
  res.json({ servers: mcpManager.listServers() });
});

mcpRouter.get('/tools', (req, res, next) => {
  try {
    const serverId =
      typeof req.query.serverId === 'string' && req.query.serverId.trim()
        ? ServerIdSchema.parse(req.query.serverId.trim())
        : undefined;
    res.json({ tools: mcpManager.listTools(serverId) });
  } catch (err) {
    next(err);
  }
});

mcpRouter.get('/status', (_req, res) => {
  res.json(mcpManager.getStatus());
});

mcpRouter.post(
  '/servers/:id/connect',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req, res, next) => {
    try {
      const id = ServerIdSchema.parse(req.params.id);
      const server = await mcpManager.connect(id);
      res.json({ server });
    } catch (err) {
      next(err);
    }
  }
);

mcpRouter.post(
  '/servers/:id/disconnect',
  requireAuth,
  requireRole('owner', 'admin'),
  async (req, res, next) => {
    try {
      const id = ServerIdSchema.parse(req.params.id);
      const server = await mcpManager.disconnect(id);
      res.json({ server });
    } catch (err) {
      next(err);
    }
  }
);

mcpRouter.post(
  '/tools/:name/execute',
  requireAuth,
  requireRole('owner', 'admin', 'member'),
  async (req, res, next) => {
    try {
      const name = ToolNameSchema.parse(req.params.name);
      const body = ExecuteToolBodySchema.parse(req.body ?? {});
      const result = await mcpManager.executeTool(name, body.arguments, body.serverId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);
