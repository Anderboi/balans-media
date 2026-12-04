"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabase } from "@/lib/supabase/server";

export async function sendSignInLink(
  _previous: { message: string; sent: boolean },
  formData: FormData,
) {
  const email = z.string().trim().pipe(z.email().max(254)).safeParse(formData.get("email"));
  if (!email.success) return { message: "Проверьте адрес электронной почты.", sent: false };

  const config = getSupabaseConfig();
  const supabase = await createSupabase("write");
  if (!config || !supabase) return { message: "Вход по email пока не настроен.", sent: false };

  const { error } = await supabase.auth.signInWithOtp({
    email: email.data,
    options: { emailRedirectTo: new URL("/", config.origin).href },
  });
  if (error?.code === "over_email_send_rate_limit") {
    return { message: "Подождите минуту перед повторным запросом ссылки.", sent: false };
  }
  if (error) return { message: "Не удалось отправить ссылку. Попробуйте позже.", sent: false };
  return { message: "Проверьте почту. Откройте ссылку в том же браузере.", sent: true };
}

export async function signOut() {
  const supabase = await createSupabase("write");
  if (supabase) {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) redirect("/login?status=sign-out");
  }
  redirect("/login");
}
