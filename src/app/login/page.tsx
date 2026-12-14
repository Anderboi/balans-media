import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { createSupabase, getIdentity } from "@/lib/supabase/server";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { signOut } from "@/app/auth/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import Link from "next/link";

export const metadata: Metadata = { title: "Вход" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const supabase = await createSupabase("read");
  if (!supabase) redirect("/");
  const identity = await getIdentity(supabase);
  if (identity && status !== "sign-out") redirect("/");

  return (
    <main className="login-page">
      <div className="login-panel">
        <div className="brand-row">
          <div className="brand login-brand">
            <span className="brand-mark" aria-hidden="true">B</span>
            <span>Balans <span className="brand-media">Media</span></span>
          </div>
          <ThemeSwitcher />
        </div>
        {identity ? (
          <>
            <h1>Не удалось выйти</h1>
            <p className="muted">Попробуйте завершить сеанс ещё раз.</p>
            <div className="form-actions">
              <Link className={buttonVariants({ variant: "ghost" })} href="/">К рабочей области</Link>
              <form action={signOut}><Button type="submit">Повторить</Button></form>
            </div>
          </>
        ) : (
          <>
            <h1>Вход в рабочую область</h1>
            <p className="muted">Мы отправим одноразовую ссылку для входа.</p>
            {status === "expired" && <p className="form-error" role="alert">Ссылка недействительна. Запросите новую в этом браузере.</p>}
            <LoginForm />
          </>
        )}
      </div>
    </main>
  );
}
