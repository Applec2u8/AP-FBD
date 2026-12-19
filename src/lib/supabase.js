import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const supabaseKey = supabaseAnonKey || supabasePublishableKey;

const hasValidConfig =
  Boolean(supabaseUrl) &&
  Boolean(supabaseKey) &&
  !supabaseUrl.includes('your-project-id') &&
  !supabaseKey.includes('your-anon-public-key');

export const isSupabaseConfigured = hasValidConfig;

export const supabaseConfigInfo = {
  hasUrl: Boolean(supabaseUrl),
  hasAnonKey: Boolean(supabaseAnonKey),
  hasPublishableKey: Boolean(supabasePublishableKey),
  url: supabaseUrl || '',
};

export const supabase = hasValidConfig
  ? createClient(supabaseUrl, supabaseKey)
  : null;
