import { createClient } from "@supabase/supabase-js";

import { defaultSupabaseUrl, defaultSupabaseAnonKey } from "./supabaseDefaults";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || defaultSupabaseUrl;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || defaultSupabaseAnonKey;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
