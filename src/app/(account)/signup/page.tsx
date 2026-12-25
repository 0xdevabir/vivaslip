import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, Field, FormMessage, Submit } from "@/components/form";
import { currentTeacher } from "@/lib/access";
import { signupAllowed } from "@/lib/env";
import { signUp } from "../actions";

export const metadata: Metadata = { title: "Create an account" };

export default async function SignupPage() {
  if (await currentTeacher()) redirect("/checks");
  if (!signupAllowed()) {
    return (
      <>
        <h1 className="text-3xl">New accounts are switched off</h1>
        <p className="mt-4">Ask the person who runs this server to open sign-up for you.</p>
        <p className="mt-6">
          <Link href="/login">Log in with an existing account</Link>
        </p>
      </>
    );
  }
  return (
    <>
      <h1 className="text-3xl">Create a teacher account</h1>
      <p className="mt-2 text-soft">Students don&apos;t need an account.</p>
      <ActionForm action={signUp} className="mt-6 space-y-5">
        <Field name="name" label="Your name" hint="Students see this name." autoComplete="name" maxLength={80} required />
        <Field name="email" label="Email" hint="Only used to log in." type="email" autoComplete="username" required />
        <Field name="password" label="Password" hint="At least 10 characters." type="password" autoComplete="new-password" required />
        <FormMessage />
        <Submit busy="Creating…" className="btn w-full">
          Create account
        </Submit>
      </ActionForm>
      <p className="mt-6">
        Have an account? <Link href="/login">Log in</Link>
      </p>
    </>
  );
}
