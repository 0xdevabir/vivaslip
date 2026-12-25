"use client";

import { useRouter } from "next/navigation";
import { ActionForm, Field, FormMessage, Submit } from "@/components/form";
import type { FormAction, FormState } from "@/lib/form";

async function logIn(data: FormData, done: () => void): Promise<FormState> {
  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: data.get("email"), password: data.get("password") }),
    });
    if (response.ok) {
      done();
      return { ok: "Logged in. Opening your checks." };
    }
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    return { error: body.error ?? "The server could not log you in. Try again in a minute." };
  } catch {
    return { error: "No connection to the server. Check your network and try again." };
  }
}

export function LoginForm() {
  const router = useRouter();
  const action: FormAction = (_previous, data) =>
    logIn(data, () => {
      router.replace("/checks");
      router.refresh();
    });
  return (
    <ActionForm action={action} className="mt-6 space-y-5">
      <Field name="email" label="Email" type="email" autoComplete="username" required />
      <Field name="password" label="Password" type="password" autoComplete="current-password" required />
      <FormMessage />
      <Submit busy="Logging in…" className="btn w-full">
        Log in
      </Submit>
    </ActionForm>
  );
}
