export function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url && !key) return null;
  if (!url || !key || !key.startsWith("sb_publishable_")) {
    throw new Error("Configure the Supabase URL and its publishable key.");
  }

  const appUrl = new URL(process.env.BALANS_APP_URL ?? "http://localhost:3000");
  const isLoopback = ["localhost", "127.0.0.1", "[::1]"].includes(appUrl.hostname);
  if (appUrl.protocol !== "https:" && !(appUrl.protocol === "http:" && isLoopback)) {
    throw new Error("BALANS_APP_URL must use HTTPS or an HTTP loopback address.");
  }

  return {
    url,
    key,
    origin: appUrl.origin,
    cookieOptions: { httpOnly: true, secure: appUrl.protocol === "https:", sameSite: "lax" as const },
  };
}
