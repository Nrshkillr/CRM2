import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client.  Only ever import this from server actions or route
 * handlers.  It is used for agent-style operations such as creating the first
 * organisation for a signed-up user.
 */
export function createSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
