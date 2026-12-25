import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Wordmark } from "@/components/wordmark";
import { findCheckByCode } from "@/lib/students";

export const metadata: Metadata = { title: "Enter your code" };

export default async function CodePage({ searchParams }: { searchParams: Promise<{ code?: string | string[] }> }) {
  const given = (await searchParams).code;
  const code = typeof given === "string" ? given.trim() : "";
  const check = code ? findCheckByCode(code) : null;
  if (check) redirect(`/c/${check.code}`);
  return (
    <div className="cover flex flex-1 flex-col">
      <header className="mx-auto w-full max-w-md px-5 pt-6">
        <Wordmark light />
      </header>
      <main id="main" className="mx-auto w-full max-w-md px-5 pb-16 pt-8">
        <form className="cover-label px-7 py-8" action="/c">
          <h1 className="text-2xl">Enter your code</h1>
          <label htmlFor="code" className="mt-5 block font-semibold">
            Code from your teacher
          </label>
          <p id="code-hint" className="text-[0.9375rem] text-soft">
            8 letters and numbers.
          </p>
          <input
            id="code"
            name="code"
            className="input tnum mt-1.5 text-2xl font-bold uppercase tracking-[0.08em]"
            defaultValue={code.slice(0, 20)}
            maxLength={20}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
            aria-invalid={code ? true : undefined}
            aria-describedby={code ? "code-hint code-error" : "code-hint"}
          />
          {code ? (
            <p id="code-error" className="mt-1.5 font-semibold" role="alert">
              No open check has this code. Look at it once more, or ask your teacher.
            </p>
          ) : null}
          <button type="submit" className="btn mt-6">
            Go to the check
          </button>
        </form>
      </main>
    </div>
  );
}
