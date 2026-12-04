"use client";

import { useActionState, useState } from "react";
import { sendSignInLink } from "@/app/auth/actions";
import { Button } from "@/components/ui/button";

export function LoginForm() {
  const [state, action, pending] = useActionState(sendSignInLink, { message: "", sent: false });
  const [email, setEmail] = useState("");
  return (
    <form action={action} className="idea-form login-form">
      <label htmlFor="login-email">Электронная почта</label>
      <input id="login-email" name="email" type="email" autoComplete="email" required maxLength={254}
        value={email} onChange={(event) => setEmail(event.target.value)} />
      {state.message && (
        <p className={state.sent ? "login-feedback" : "form-error"} role={state.sent ? "status" : "alert"}>
          {state.message}
        </p>
      )}
      <Button type="submit" disabled={pending}>{pending ? "Отправляем…" : "Отправить ссылку"}</Button>
    </form>
  );
}
