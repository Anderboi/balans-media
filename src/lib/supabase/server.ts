import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseConfig } from "./config";

type CookieAccess = "read" | "write";

export async function createSupabase(access: CookieAccess) {
  const config = getSupabaseConfig();
  if (!config) return null;
  const store = await cookies();

  return createServerClient(config.url, config.key, {
    cookieOptions: config.cookieOptions,
    cookies: {
      getAll: () => store.getAll(),
      setAll(values) {
        if (access === "write") {
          for (const { name, value, options } of values) store.set(name, value, options);
        }
      },
    },
  });
}

export async function getIdentity(supabase: NonNullable<Awaited<ReturnType<typeof createSupabase>>>) {
  const { data, error } = await supabase.auth.getClaims();
  return !error && data?.claims.sub ? { id: data.claims.sub } : null;
}

export async function clientFor(userId: string) {
  const supabase = await createSupabase("write");
  if (!supabase) return null;
  const identity = await getIdentity(supabase);
  return identity?.id === userId ? supabase : null;
}
