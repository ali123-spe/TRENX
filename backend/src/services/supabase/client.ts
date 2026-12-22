import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { env } from '../../config/env.js';

export function isSupabaseConfigured(): boolean {
  return Boolean(
    env.SUPABASE_URL &&
      env.SUPABASE_ANON_KEY &&
      !env.SUPABASE_URL.includes('your-project-ref') &&
      !env.SUPABASE_ANON_KEY.includes('your-supabase-anon-key')
  );
}

/**
 * Creates a Supabase client scoped to the authenticated user's JWT so RLS is enforced.
 */
export function createUserSupabaseClient(accessToken: string): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function createAnonSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
