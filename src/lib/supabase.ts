import { createClient, SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_PROJECT_REF = 'stkoctnsbmgxrvpfmozo';
const DEFAULT_SUPABASE_URL = `https://${SUPABASE_PROJECT_REF}.supabase.co`;
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_WGTQ0jcSwxeb5ebNdgtAqg_iTOcdZqJ';

const envUrl = import.meta.env.VITE_SUPABASE_URL;
const envAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const SUPABASE_URL_ACTIVE =
  envUrl && envUrl !== 'undefined' && envUrl.startsWith('http')
    ? envUrl
    : DEFAULT_SUPABASE_URL;

const supabaseAnonKey =
  envAnonKey && envAnonKey !== 'undefined' && envAnonKey.length > 10
    ? envAnonKey
    : DEFAULT_SUPABASE_PUBLISHABLE_KEY;

export const supabase: SupabaseClient = createClient(SUPABASE_URL_ACTIVE, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true
  }
});
