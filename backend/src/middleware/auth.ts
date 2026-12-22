import type { NextFunction, Request, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  createAnonSupabaseClient,
  createUserSupabaseClient,
  isSupabaseConfigured,
} from '../services/supabase/client.js';

export type UserRole = 'owner' | 'admin' | 'member';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
  accessToken?: string;
  supabase?: SupabaseClient;
}

export interface AuthDependencies {
  isConfigured: () => boolean;
  createAnonClient: () => SupabaseClient | null;
  createUserClient: (token: string) => SupabaseClient | null;
}

const defaultDeps: AuthDependencies = {
  isConfigured: isSupabaseConfigured,
  createAnonClient: createAnonSupabaseClient,
  createUserClient: createUserSupabaseClient,
};

async function resolveUserRole(userClient: SupabaseClient | null, userId: string): Promise<UserRole> {
  if (!userClient) return 'member';
  try {
    const { data, error } = await userClient
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .maybeSingle();
    if (!error && data && (data.role === 'owner' || data.role === 'admin' || data.role === 'member')) {
      return data.role;
    }
  } catch {
    // Fallback to least-privileged member role if profile lookup is unavailable
  }
  return 'member';
}

export function createAuthMiddleware(deps: AuthDependencies = defaultDeps) {
  async function attachOptionalAuth(
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): Promise<void> {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ') || !deps.isConfigured()) {
      next();
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    const anon = deps.createAnonClient();
    if (!anon || !token) {
      next();
      return;
    }

    const { data, error } = await anon.auth.getUser(token);
    if (!error && data.user) {
      const userClient = deps.createUserClient(token);
      const role = await resolveUserRole(userClient, data.user.id);
      req.user = { id: data.user.id, email: data.user.email ?? '', role };
      req.accessToken = token;
      req.supabase = userClient ?? undefined;
    }
    next();
  }

  async function requireAuth(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    if (!deps.isConfigured()) {
      res.status(503).json({
        error: 'Authentication service is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY.',
      });
      return;
    }

    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing Bearer authentication token.' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    const anon = deps.createAnonClient();
    if (!anon || !token) {
      res.status(401).json({ error: 'Invalid authentication token.' });
      return;
    }

    const { data, error } = await anon.auth.getUser(token);
    if (error || !data.user) {
      res.status(401).json({ error: 'Invalid or expired authentication token.' });
      return;
    }

    const userClient = deps.createUserClient(token);
    const role = await resolveUserRole(userClient, data.user.id);
    req.user = { id: data.user.id, email: data.user.email ?? '', role };
    req.accessToken = token;
    req.supabase = userClient ?? undefined;
    next();
  }

  function requireRole(...allowedRoles: UserRole[]) {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
      if (!req.user) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      if (!allowedRoles.includes(req.user.role)) {
        res.status(403).json({
          error: `Insufficient permissions. Required role: ${allowedRoles.join(' or ')}.`,
        });
        return;
      }
      next();
    };
  }

  return { attachOptionalAuth, requireAuth, requireRole };
}

const defaultAuth = createAuthMiddleware();
export const attachOptionalAuth = defaultAuth.attachOptionalAuth;
export const requireAuth = defaultAuth.requireAuth;
export const requireRole = defaultAuth.requireRole;
