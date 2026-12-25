import type { Metadata } from "next";
import Link from "next/link";
import { CopyButton } from "@/components/copy-button";
import { Cover } from "@/components/cover";
import { ActionForm, FormMessage, Submit, Tick } from "@/components/form";
import { LocalTime } from "@/components/local-time";
import { ownCheck } from "@/lib/access";
import { settle } from "@/lib/answers";
import { DAY, checkState, hasPreview } from "@/lib/checks";
import { appUrl } from "@/lib/env";
import { overview } from "@/lib/results";
import { markedStudents, reviewQueue } from "@/lib/review";
import { listStudents } from "@/lib/students";
import { count } from "@/lib/words";
import { closeCheckAction, deleteCheckAction, openCheckAction } from "../actions";
import { Results } from "./results";
import { StudentList } from "./student-list";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return { title: (await ownCheck((await params).id)).check.title };
}

const STATE = { draft: "Draft, not open yet", open: "Open", closed: "Closed" } as const;

export default async function CheckPage({ params }: { params: Promise<{ id: string }> }) {
  const { check } = await ownCheck((await params).id);
  const state = checkState(check);
  if (state !== "draft") settle({ checkId: check.id });
  const waiting = reviewQueue(check.id).length;
  const students = listStudents(check.id);
  const marked = markedStudents(check.id);
  const facts = overview(check, students, marked);
  const toMark = students.filter((s) => s.status === "submitted" && s.contentDeletedAt === null && !marked.has(s.id)).length;
  const list = check.entry === "list" && state !== "draft";
  const link = `${appUrl()}/c/${check.code}`;

  return (
    <>
      <Cover
        title={check.title}
        demo={check.isDemo}
        lines={[
          { name: "Status", value: STATE[state] },
          { name: "Questions", value: `${check.questionCount}, with ${check.thinkSeconds} s to think and ${check.answerSeconds} s to answer` },
          { name: state === "closed" ? "Closed" : "Closes", value: <LocalTime ms={check.closesAt} time /> },
          { name: "Deletes work", value: <LocalTime ms={check.closesAt + check.retentionDays * DAY} /> },
        ]}
        aside={
          state === "draft" || check.entry === "list" ? null : (
            <div>
              <p>Code for your students</p>
              <p className="tnum mt-1 text-5xl font-bold tracking-[0.08em] sm:text-6xl">
                {check.code.slice(0, 4)} {check.code.slice(4)}
              </p>
              <p className="mt-3 break-all">{link}</p>
              <div className="mt-4">
                <CopyButton text={link} className="btn btn-quiet border-sheet!">
                  Copy the link
                </CopyButton>
              </div>
            </div>
          )
        }
      />
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-5 py-8">
        {check.isDemo ? (
          <p className="notice mb-6 max-w-3xl">
            <strong>This is a demo.</strong> The students and their texts are made up, and the recordings are tones, not voices. To see the
            student&apos;s side, open Noor (demo), copy the private link and open it in a private window.
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          {waiting ? (
            <Link href={`/checks/${check.id}/review`} className="btn">
              Mark {waiting} {waiting === 1 ? "student" : "students"}
            </Link>
          ) : null}
          {list && !check.isDemo ? (
            <Link href={`/checks/${check.id}/list`} className={students.length ? "btn btn-quiet" : "btn"}>
              {students.length ? "Class list and links" : "Add your class list"}
            </Link>
          ) : null}
          <Link href={`/checks/${check.id}/edit`} className="btn btn-quiet">
            {state === "draft" ? "Settings and questions" : "Settings and close date"}
          </Link>
          {state === "open" ? (
            <ActionForm
              action={closeCheckAction.bind(null, check.id)}
              confirm="Close this check now? Students can finish a question they have opened, but not open another. You can open it again in Settings."
            >
              <Submit busy="Closing…" className="btn btn-quiet">
                Close now
              </Submit>
            </ActionForm>
          ) : null}
        </div>

        {state === "draft" ? null : facts.invited ? (
          <Results check={check} facts={facts} coming={toMark - waiting} />
        ) : (
          <p className="mt-5">
            {list ? "No students take part yet." : "No students yet. Show them the code above, or send them the link."}
          </p>
        )}

        {state === "draft" ? (
          <section className="sheet mt-8 max-w-3xl p-6 sm:p-8" aria-labelledby="open-title">
            <h2 id="open-title" className="text-xl">
              Open the check
            </h2>
            {hasPreview(check) ? (
              <ActionForm action={openCheckAction.bind(null, check.id)} className="mt-4 space-y-3">
                <Tick name="permission">I have checked that my school lets me record students with this tool.</Tick>
                <Tick name="age">
                  No student in this check is under 13, and I have followed my school&apos;s rules for any student under 18.
                </Tick>
                <FormMessage />
                {check.entry === "list" ? <p>You add your class list right after this.</p> : null}
                <Submit busy="Opening…">Open for students</Submit>
                <p className="text-[0.9375rem] text-soft">
                  The time you confirm this is saved. Your school may want to see <Link href="/schools">the facts about data</Link>.
                </p>
              </ActionForm>
            ) : (
              <>
                <p className="mt-3">First look at the questions your settings make from a sample text.</p>
                <Link href={`/checks/${check.id}/edit?step=questions`} className="btn mt-5">
                  Look at the questions
                </Link>
              </>
            )}
          </section>
        ) : null}
        <StudentList check={check} students={students} marked={marked} />
        <section className="mt-14 max-w-3xl border-t border-rule pt-6" aria-labelledby="delete-title">
          <h2 id="delete-title" className="text-xl">
            Delete this check
          </h2>
          <p className="mt-2">
            {students.length
              ? `Everything goes at once: ${count(students.length, "student")} with their work, recordings, scores and comments. Download the results first if you need them.`
              : "The settings and questions go at once. No student has sent anything."}
          </p>
          <ActionForm
            action={deleteCheckAction.bind(null, check.id)}
            className="mt-4 space-y-3"
            confirm={`Delete “${check.title}” now${students.length ? `, with everything from ${count(students.length, "student")}` : ""}? This can't be undone.`}
          >
            <Submit busy="Deleting…" className="btn btn-quiet">
              Delete this check
            </Submit>
            <FormMessage />
          </ActionForm>
        </section>
      </main>
    </>
  );
}
