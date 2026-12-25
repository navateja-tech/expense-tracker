import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const rawSupabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

function normalizeSupabaseUrl(raw?: string): string | null {
  if (!raw || !raw.startsWith('http') || raw.includes('YOUR_PROJECT_ID')) {
    return null;
  }
  try {
    // Strip any accidental trailing path (e.g. /rest/v1, /auth/v1, /dashboard)
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

const supabaseUrl = normalizeSupabaseUrl(rawSupabaseUrl);

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
