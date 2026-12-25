import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, FormMessage, Submit } from "@/components/form";
import { LocalTime } from "@/components/local-time";
import { requireTeacher } from "@/lib/access";
import { checkState, listChecks } from "@/lib/checks";
import { loadDemoAction } from "./actions";

export const metadata: Metadata = { title: "Checks" };

export default async function ChecksPage() {
  const teacher = await requireTeacher();
  const list = listChecks(teacher.id);
  return (
    <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-5 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl">Your checks</h1>
        {list.length ? (
          <Link href="/checks/new" className="btn">
            Create a check
          </Link>
        ) : null}
      </div>
      {list.length ? (
        <ul className="sheet mt-8 divide-y divide-rule">
          {list.map((check) => {
            const state = checkState(check);
            return (
              <li key={check.id} className="relative flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1 px-5 py-4 hover:bg-book-tint">
                <h2 className="min-w-0 flex-1 basis-64 text-lg">
                  <Link href={`/checks/${check.id}`} className="after:absolute after:inset-0">
                    {check.isDemo ? "Demo: " : ""}
                    {check.title}
                  </Link>
                </h2>
                <p className="text-soft">
                  {state === "draft" ? "Draft" : state === "open" ? "Open until " : "Closed "}
                  {state === "draft" ? null : <LocalTime ms={check.closesAt} />}
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="sheet mt-8 max-w-2xl p-6 sm:p-8">
          <h2 className="text-xl">Start with one class and one piece of work</h2>
          <p className="mt-3">
            Set the times, look at the questions, and share one link. Students need no account. You hear their answers when
            it suits you.
          </p>
          <Link href="/checks/new" className="btn mt-6">
            Create a check
          </Link>
          <div className="mt-8 border-t border-rule pt-6">
            <h3 className="text-lg">Or look around first</h3>
            <p className="mt-2">
              The demo class has six made-up students. Four have finished and wait to be marked. Their recordings are tones, not voices.
            </p>
            <ActionForm action={loadDemoAction} className="mt-4 space-y-3">
              <Submit busy="Loading…" className="btn btn-quiet">
                Load a demo class
              </Submit>
              <FormMessage />
            </ActionForm>
          </div>
        </div>
      )}
    </main>
  );
}
