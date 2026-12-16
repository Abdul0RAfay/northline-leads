"use client";

import { useActionState } from "react";
import { loginAction } from "@/server/actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, { error: "" });
  return (
    <form action={action} className="mt-6 space-y-4">
      {state.error ? <p className="err">{state.error}</p> : null}
      <label className="field">
        <span>Email</span>
        <input className="control" name="email" type="email" autoComplete="username" required />
      </label>
      <label className="field">
        <span>Password</span>
        <input className="control" name="password" type="password" autoComplete="current-password" required />
      </label>
      <button className="btn btn-primary" type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
