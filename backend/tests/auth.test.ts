import assert from 'node:assert/strict';
import test from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Response } from 'express';
import {
  AuthenticatedRequest,
  createAuthMiddleware,
  UserRole,
} from '../src/middleware/auth.js';

function createMockRes() {
  const state: { statusCode: number; body: unknown } = { statusCode: 200, body: null };
  const res = {
    status(code: number) {
      state.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      state.body = payload;
      return res;
    },
  } as unknown as Response;
  return { res, state };
}

function createFakeSupabase(validToken: string, role: UserRole): SupabaseClient {
  return {
    auth: {
      async getUser(token: string) {
        if (token === validToken) {
          return {
            data: { user: { id: 'user-123', email: 'analyst@ingsol.com' } },
            error: null,
          };
        }
        return { data: { user: null }, error: new Error('Invalid JWT') };
      },
    },
    from() {
      return {
        select() {
          return {
            eq() {
              return {
                async maybeSingle() {
                  return { data: { role }, error: null };
                },
              };
            },
          };
        },
      };
    },
  } as unknown as SupabaseClient;
}

test('requireAuth returns 503 when Supabase is not configured', async () => {
  const { requireAuth } = createAuthMiddleware({
    isConfigured: () => false,
    createAnonClient: () => null,
    createUserClient: () => null,
  });

  const req = { headers: {} } as AuthenticatedRequest;
  const { res, state } = createMockRes();
  let nextCalled = false;

  await requireAuth(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(state.statusCode, 503);
});

test('requireAuth rejects missing or invalid Bearer JWT with 401', async () => {
  const fake = createFakeSupabase('valid-jwt', 'member');
  const { requireAuth } = createAuthMiddleware({
    isConfigured: () => true,
    createAnonClient: () => fake,
    createUserClient: () => fake,
  });

  // Missing header
  const reqMissing = { headers: {} } as AuthenticatedRequest;
  const r1 = createMockRes();
  await requireAuth(reqMissing, r1.res, () => {});
  assert.equal(r1.state.statusCode, 401);

  // Invalid JWT
  const reqBad = { headers: { authorization: 'Bearer bad-jwt' } } as AuthenticatedRequest;
  const r2 = createMockRes();
  await requireAuth(reqBad, r2.res, () => {});
  assert.equal(r2.state.statusCode, 401);
});

test('requireAuth accepts valid JWT and attaches user, role, and RLS-scoped client', async () => {
  const fake = createFakeSupabase('valid-jwt', 'admin');
  const { requireAuth } = createAuthMiddleware({
    isConfigured: () => true,
    createAnonClient: () => fake,
    createUserClient: () => fake,
  });

  const req = { headers: { authorization: 'Bearer valid-jwt' } } as AuthenticatedRequest;
  const { res } = createMockRes();
  let nextCalled = false;

  await requireAuth(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(req.user?.id, 'user-123');
  assert.equal(req.user?.email, 'analyst@ingsol.com');
  assert.equal(req.user?.role, 'admin');
  assert.ok(req.supabase);
});

test('requireRole enforces owner/admin vs member permissions for MCP actions', () => {
  const { requireRole } = createAuthMiddleware({
    isConfigured: () => true,
    createAnonClient: () => null,
    createUserClient: () => null,
  });

  const adminGuard = requireRole('owner', 'admin');
  const memberExecGuard = requireRole('owner', 'admin', 'member');

  // Member denied on server connect/disconnect (403)
  const memberReq = {
    user: { id: 'u1', email: 'm@ingsol.com', role: 'member' },
  } as AuthenticatedRequest;
  const denied = createMockRes();
  let deniedNext = false;
  adminGuard(memberReq, denied.res, () => {
    deniedNext = true;
  });
  assert.equal(deniedNext, false);
  assert.equal(denied.state.statusCode, 403);

  // Member allowed on tool execution
  const allowed = createMockRes();
  let allowedNext = false;
  memberExecGuard(memberReq, allowed.res, () => {
    allowedNext = true;
  });
  assert.equal(allowedNext, true);
});
