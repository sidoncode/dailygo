import { createClient } from "@supabase/supabase-js";

/** Service-role client. Server only; bypasses RLS, so always scope queries by user. */
export function adminSupabase() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
