import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client for API routes. Created per request (no module-level
 * state on Vercel) and fails loudly when the secret key is missing, rather
 * than silently falling back to the publishable key.
 */
export function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Server misconfigured: NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing");
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
