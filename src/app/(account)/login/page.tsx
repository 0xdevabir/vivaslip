import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentTeacher } from "@/lib/access";
import { signupAllowed } from "@/lib/env";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  if (await currentTeacher()) redirect("/checks");
  return (
    <>
      <h1 className="text-3xl">Log in</h1>
      {(await searchParams).deleted ? <p className="notice mt-5">Your account and everything in it is deleted.</p> : null}
      <LoginForm />
      {signupAllowed() ? (
        <p className="mt-6">
          New here? <Link href="/signup">Create an account</Link>
        </p>
      ) : null}
      <p className="mt-2 text-[0.9375rem] text-soft">
        Forgot your password? This server does not send email. The person who runs it can set a new one for you.
      </p>
    </>
  );
}
