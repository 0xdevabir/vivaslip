import Link from "next/link";
import { ActionForm, Submit } from "@/components/form";
import type { Check, Participant } from "@/db/schema";
import { count, isAsking, labelWord, otherWayWords, statusWords } from "@/lib/words";
import { approveAllAction } from "../actions";

/** Everyone in the check. The ones who wait for the teacher come first, the ones not chosen last. */
export function StudentList({ check, students, marked }: { check: Check; students: Participant[]; marked: Set<string> }) {
  if (!students.length) return null;
  const asking = students.filter(isAsking);
  const waiting = students.filter((s) => s.status === "awaiting_approval" && s.answerMode !== "in_person" && s.contentDeletedAt === null);
  const first = new Set([...asking, ...waiting]);
  const rest = students.filter((s) => !first.has(s));
  const ordered = [...first, ...rest.filter((s) => s.status !== "not_invited"), ...rest.filter((s) => s.status === "not_invited")];
  return (
    <section className="mt-10 max-w-3xl" aria-labelledby="students-title">
      <h2 id="students-title" className="text-2xl">
        {count(students.length, "student")}
      </h2>
      {asking.length ? (
        <p className="notice mt-4">
          {asking.length === 1 ? "1 student asks" : `${asking.length} students ask`} for another way to answer. Open the student to choose
          typed answers, more time or a talk in person.
        </p>
      ) : null}
      {waiting.length ? (
        <div className="notice mt-4 flex flex-wrap items-center justify-between gap-4">
          <p className="min-w-0 flex-1 basis-64">
            {waiting.length === 1 ? "1 student waits" : `${waiting.length} students wait`} for you to read their questions. Open a student to
            read them, or approve them all as they are.
          </p>
          <ActionForm action={approveAllAction.bind(null, check.id)} confirm={`Approve the questions of ${count(waiting.length, "student")} without changes?`}>
            <Submit busy="Approving…" className="btn btn-small">
              Approve all
            </Submit>
          </ActionForm>
        </div>
      ) : null}
      <table className="mt-4 w-full table-fixed border-collapse text-left">
        <thead>
          <tr className="border-b-2 border-ink">
            <th className="w-1/2 py-2 pr-3">{labelWord(check)}</th>
            <th className="py-2">Status</th>
          </tr>
        </thead>
        <tbody>
          {ordered.map((s) => (
            <tr key={s.id} className="border-b border-rule">
              <td className="pr-3 [overflow-wrap:anywhere]">
                <Link href={`/checks/${check.id}/students/${s.id}`} className="inline-flex min-h-11 items-center py-1.5">
                  {s.label}
                </Link>
              </td>
              <td className="py-1.5">
                <span className={first.has(s) ? "font-semibold" : ""}>{statusWords(s, marked.has(s.id))}</span>
                {s.answerMode !== "in_person" && s.status !== "stopped" && otherWayWords(s) ? (
                  <span className="block text-[0.9375rem] text-soft">{otherWayWords(s)}</span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
