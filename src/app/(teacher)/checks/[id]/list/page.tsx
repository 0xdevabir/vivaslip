import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CopyButton } from "@/components/copy-button";
import { Cover } from "@/components/cover";
import { ActionForm, Field, FormMessage, Submit } from "@/components/form";
import { LocalTime } from "@/components/local-time";
import { ownCheck } from "@/lib/access";
import { canDraw, drawRecord, invitedCount, listDraws } from "@/lib/class-list";
import { listStudents } from "@/lib/students";
import { count } from "@/lib/words";
import { drawAction, inviteAllAction } from "./actions";
import { AddForm } from "./add-form";

export const metadata: Metadata = { title: "Class list" };

export default async function ClassListPage({ params }: { params: Promise<{ id: string }> }) {
  const { check } = await ownCheck((await params).id);
  if (check.entry !== "list" || check.status === "draft") redirect(`/checks/${check.id}`);
  const students = listStudents(check.id);
  const chosen = invitedCount(students);
  const left = students.length - chosen;
  const drawPossible = canDraw(check.id);
  const draws = listDraws(check.id);
  const what = check.labelKind === "id" ? "Student IDs" : "Names";

  return (
    <>
      <Cover
        title="Class list"
        demo={check.isDemo}
        lines={[
          { name: "Check", value: <Link href={`/checks/${check.id}`}>{check.title}</Link> },
          { name: "On the list", value: count(students.length, "student") },
          { name: "Chosen", value: count(chosen, "student") },
        ]}
      />
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-5 py-8">
        <div className="max-w-3xl space-y-10">
          <section aria-labelledby="add-title">
            <h2 id="add-title" className="text-2xl">
              {students.length ? "Add more students" : "Add your students"}
            </h2>
            <AddForm checkId={check.id} what={what} />
          </section>

          {students.length ? (
            <section className="border-t border-rule pt-6" aria-labelledby="choose-title">
              <h2 id="choose-title" className="text-2xl">
                Choose who takes part
              </h2>
              {left ? (
                <ActionForm
                  action={inviteAllAction.bind(null, check.id)}
                  className="mt-4"
                  confirm={draws.length ? `Choose the other ${count(left, "student")} too, not only the ones from the draw?` : undefined}
                >
                  <Submit className={draws.length ? "btn btn-quiet" : "btn"}>
                    {chosen ? `Choose the other ${left} too` : `Choose all ${students.length}`}
                  </Submit>
                </ActionForm>
              ) : (
                <p className="mt-3">Everyone on the list takes part.</p>
              )}
              <h3 className="mt-7 text-lg">Or draw a random part</h3>
              {drawPossible ? (
                <ActionForm
                  action={drawAction.bind(null, check.id)}
                  className="mt-2 space-y-3"
                  confirm={chosen ? "Draw again? The result replaces who is chosen now. Earlier draws stay in the record." : undefined}
                >
                  <Field name="percent" label="Share of the list" unit="%" inputMode="numeric" defaultValue={draws[0]?.percent ?? 30} inputClassName="w-24!" />
                  <p className="text-[0.9375rem] text-soft">
                    Rounded up, at least 1 student. You can draw again only until the first student starts, and every draw stays in the record.
                  </p>
                  <FormMessage />
                  <Submit busy="Drawing…" className="btn btn-quiet">
                    Draw at random
                  </Submit>
                </ActionForm>
              ) : (
                <p className="mt-2">A student has started, so the draw can&apos;t be done again. You can still choose one more student from their own page.</p>
              )}
            </section>
          ) : null}

          {chosen ? (
            <section className="border-t border-rule pt-6" aria-labelledby="links-title">
              <h2 id="links-title" className="text-2xl">
                Send the links
              </h2>
              <p className="mt-3">
                The file has a private link for each chosen student. VivaSlip sends no email, so use your own, for example with mail merge. Keep the
                file to yourself: anyone who has a link can answer as that student.
              </p>
              <a href={`/checks/${check.id}/links.csv`} download className="btn mt-4">
                Download the links (CSV)
              </a>
            </section>
          ) : null}

          {draws.length ? (
            <section className="border-t border-rule pt-6" aria-labelledby="draws-title">
              <h2 id="draws-title" className="text-2xl">
                Record of draws
              </h2>
              <p className="mt-3">
                Each draw mixes a new random number with every name and takes the first ones in the sorted result, so anyone with the record can do
                it again and get the same students.
              </p>
              <ul className="mt-4 divide-y divide-rule border-y border-rule">
                {draws.map((draw, i) => (
                  <li key={draw.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <p className="min-w-0 flex-1 basis-64">
                      <LocalTime ms={draw.createdAt} time />: {draw.drawn} of {draw.listed} students, {draw.percent}%
                      {i ? <span className="text-soft"> (replaced by a later draw)</span> : null}
                    </p>
                    <CopyButton text={drawRecord(check, draw, students)} className="btn btn-quiet btn-small">
                      Copy the record
                    </CopyButton>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </main>
    </>
  );
}
