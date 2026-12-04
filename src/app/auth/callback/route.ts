import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabase } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const config = getSupabaseConfig();
  if (!config) return new Response(null, { status: 404 });
  const supabase = await createSupabase("write");
  const code = request.nextUrl.searchParams.get("code");
  const result = code && supabase ? await supabase.auth.exchangeCodeForSession(code) : null;
  const response = NextResponse.redirect(new URL(
    result?.data.session ? "/" : "/login?status=expired",
    config.origin,
  ), 303);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
