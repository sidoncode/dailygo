import { createBrowserClient } from "@supabase/ssr";
import { isDemo } from "../demo";
import { demoClient } from "./mock";

export const isConfigured =
  isDemo || Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

let client: ReturnType<typeof createBrowserClient> | null = null;

export function supabase(): ReturnType<typeof createBrowserClient> {
  if (isDemo) return demoClient as unknown as ReturnType<typeof createBrowserClient>;
  if (!client) {
    client = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || "http://localhost:54321",
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "missing-anon-key",
    );
  }
  return client;
}
