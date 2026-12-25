import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { CopyButton } from "@/components/copy-button";
import { Cover } from "@/components/cover";
import { ActionForm, FormMessage, Submit } from "@/components/form";
import { LocalTime } from "@/components/local-time";
import { getDb } from "@/db/client";
import { reviews } from "@/db/schema";
import { ownParticipant } from "@/lib/access";
import { settle } from "@/lib/answers";
import { canChange, canGiveAnother, sentenceChoices, studentDetail } from "@/lib/changes";
import { isOpen } from "@/lib/checks";
import { studentLink } from "@/lib/student-links";
import { isAsking, otherWayWords, statusWords } from "@/lib/words";
import { anotherAction, approveAction, deleteStudentAction, newLinkAction } from "./actions";
import { inviteOneAction } from "../../list/actions";
import { ChangeQuestion } from "./change-question";
import { OtherWayForm } from "./other-way";

type Props = { params: Promise<{ id: string; pid: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await ownParticipant((await params).pid)).participant.label };
}

const STATUS = {
  pending: "Not opened yet",
  shown: "Open right now",
  recording: "Open right now",
  committed: "Answered",
  saved: "Answered",
  missed: "Opened, no answer",
} as const;

export default async function StudentDetailPage({ params }: Props) {
  const { id, pid } = await params;
  settle({ participantId: pid });
  const { check, participant } = await ownParticipant(pid);
  if (check.id !== id) notFound();
  const marked = Boolean(getDb().select({ at: reviews.reviewedAt }).from(reviews).where(eq(reviews.participantId, pid)).get()?.at);
  const { text, asked, reserve, replaced } = studentDetail(pid);
  const choices = text === null || !asked.some((q) => canChange(participant, q)) ? [] : sentenceChoices(check, text);
  const sentence = (q: { passageStart: number | null; passageEnd: number | null }) =>
    text !== null && q.passageStart !== null && q.passageEnd !== null ? text.slice(q.passageStart, q.passageEnd) : null;
  const asking = isAsking(participant);
  const inPerson = participant.answerMode === "in_person" && participant.status !== "stopped";
  const waiting = participant.status === "awaiting_approval" && !inPerson && participant.contentDeletedAt === null;
  const canChoose = ["invited", "awaiting_approval", "ready", "in_progress"].includes(participant.status) && participant.contentDeletedAt === null;
  const theirWay = otherWayWords(participant);
  const ways = canChoose ? (
    <section className={asking ? "sheet mb-10 p-5 sm:p-6" : "mt-10 border-t border-rule pt-6"} aria-labelledby="way-title">
      <h2 id="way-title" className="text-xl">
        {asking ? "This student asks for another way to answer" : "How this student answers"}
      </h2>
      {asking ? <p className="mt-2">The student was not asked for a reason, and doesn&apos;t have to give one.</p> : null}
      {isOpen(check) ? null : (
        <p className="mt-2">
          The check is closed, so only a talk in person is possible now. For the other ways, first{" "}
          <Link href={`/checks/${check.id}/edit`}>set a later closing date</Link>.
        </p>
      )}
      <OtherWayForm key={`${participant.answerMode} ${participant.timeFactor}`} participantId={pid} mode={participant.answerMode} factor={participant.timeFactor} />
    </section>
  ) : null;

  return (
    <>
      <Cover
        title={participant.label}
        lines={[
          { name: "Check", value: <Link href={`/checks/${check.id}`}>{check.isDemo ? "Demo: " : ""}{check.title}</Link> },
          { name: "Status", value: statusWords(participant, marked) },
          ...(theirWay && !inPerson ? [{ name: "Answers", value: theirWay }] : []),
          ...(participant.deleteContentAt === null || participant.contentDeletedAt !== null
            ? []
            : [{ name: "Deletes work", value: <LocalTime ms={participant.deleteContentAt} /> }]),
        ]}
      />
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-5 py-8">
        <div className="max-w-3xl">
        {participant.status === "not_invited" ? (
          <div className="notice mb-8 flex flex-wrap items-center justify-between gap-4">
            <p className="min-w-0 flex-1 basis-64">This student is on your list but is not chosen, so they have nothing to do.</p>
            <ActionForm action={inviteOneAction.bind(null, pid)}>
              <Submit className="btn btn-quiet">Choose this student too</Submit>
            </ActionForm>
          </div>
        ) : null}
        {asking ? ways : null}
        {inPerson && participant.status !== "submitted" ? (
          <div className="notice mb-8 flex flex-wrap items-center justify-between gap-4">
            <p className="min-w-0 flex-1 basis-64">You ask the questions yourself, in a talk. The marking page shows them one by one.</p>
            <Link href={`/checks/${check.id}/review?student=${pid}`} className="btn">
              Ask and mark in person
            </Link>
          </div>
        ) : null}
        {waiting ? (
          <div className="notice mb-8 flex flex-wrap items-center justify-between gap-4">
            <p className="min-w-0 flex-1 basis-64">The student is waiting. Read the questions, change what you like, then let the student see them.</p>
            <ActionForm action={approveAction.bind(null, pid)}>
              <Submit busy="Approving…">Approve these questions</Submit>
            </ActionForm>
          </div>
        ) : null}
        {participant.status === "submitted" && (marked || !participant.contentDeletedAt) ? (
          <Link href={`/checks/${check.id}/review?student=${pid}`} className="btn mb-8">
            {marked ? "Open the marking again" : "Mark this student"}
          </Link>
        ) : null}

        {asked.length ? (
          <section aria-labelledby="questions-title">
            <h2 id="questions-title" className="text-2xl">
              Questions
            </h2>
            <ol className="mt-4 space-y-5">
              {asked.map((q, i) => (
                <li key={q.id} className="sheet p-5 sm:p-6">
                  <p className="text-[0.9375rem] text-soft">
                    Question {i + 1}
                    {inPerson && q.status === "pending" ? "" : `, ${STATUS[q.status].toLowerCase()}`}
                    {q.edited ? ", changed by you" : ""}
                  </p>
                  {sentence(q) ? (
                    <blockquote className="mt-2 font-serif leading-8 [overflow-wrap:anywhere]">
                      <mark className="marked box-decoration-clone">{sentence(q)}</mark>
                    </blockquote>
                  ) : participant.contentDeletedAt === null ? (
                    <p className="mt-2 text-soft">About the whole work</p>
                  ) : null}
                  <p className="mt-2 text-xl font-semibold [overflow-wrap:anywhere]">{q.text || "The wording is deleted."}</p>
                  {canChange(participant, q) ? (
                    <ChangeQuestion
                      key={`${q.id} ${q.text}`}
                      question={{ id: q.id, text: q.text, start: q.passageStart }}
                      choices={choices.map((c) => ({ start: c.start, text: text!.slice(c.start, c.end) }))}
                      reserve={reserve.map((r) => ({ id: r.id, text: r.text, sentence: sentence(r) }))}
                    />
                  ) : null}
                  {canGiveAnother(participant, q) ? (
                    <ActionForm
                      action={anotherAction.bind(null, q.id)}
                      className="mt-4"
                      confirm="Give another question instead of this one? The first one and its answer stay in the history, but its score is removed."
                    >
                      <Submit busy="One moment…" className="btn btn-quiet btn-small" disabled={!isOpen(check)}>
                        Give another question
                      </Submit>
                      {isOpen(check) ? null : (
                        <p className="mt-2 text-[0.9375rem] text-soft">
                          The check is closed. <Link href={`/checks/${check.id}/edit`}>Set a later closing date</Link> to give another question.
                        </p>
                      )}
                      <FormMessage />
                    </ActionForm>
                  ) : null}
                </li>
              ))}
            </ol>
          </section>
        ) : (
          <p className="sheet p-6">
            {participant.status === "stopped"
              ? "This student stopped and deleted what they sent. The questions are deleted too."
              : participant.contentDeletedAt !== null
                ? "The work of this student is deleted."
                : "There are no questions yet. They are made when the student sends the work."}
          </p>
        )}

        {replaced.length ? (
          <section className="mt-8" aria-labelledby="replaced-title">
            <h2 id="replaced-title" className="text-xl">
              Replaced questions
            </h2>
            <ul className="mt-3 divide-y divide-rule border-y border-rule">
              {replaced.map((q) => (
                <li key={q.id} className="py-3">
                  <p className="[overflow-wrap:anywhere]">{q.text || "The wording is deleted."}</p>
                  <p className="text-[0.9375rem] text-soft">{STATUS[q.status]}. You gave another question instead.</p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {asking ? null : ways}

        {["stopped", "not_invited"].includes(participant.status) ? null : (
          <section className="mt-10 border-t border-rule pt-6" aria-labelledby="link-title">
            <h2 id="link-title" className="text-xl">
              Private link
            </h2>
            <p className="mt-2">
              For a student who has lost it. Check that you send it to the right person: anyone who has it can answer as{" "}
              {participant.label}.
            </p>
            <div className="mt-4 flex flex-wrap items-start gap-3">
              <CopyButton text={studentLink(participant)}>Copy the private link</CopyButton>
              <ActionForm
                action={newLinkAction.bind(null, pid)}
                confirm="Make a new link? The old one stops working at once, also on the device the student is using now."
              >
                <Submit busy="One moment…" className="btn-text">
                  Replace it with a new link
                </Submit>
                <FormMessage />
              </ActionForm>
            </div>
          </section>
        )}

        <section className="mt-10 border-t border-rule pt-6" aria-labelledby="delete-title">
          <h2 id="delete-title" className="text-xl">
            Delete this student
          </h2>
          <p className="mt-2">
            {check.labelKind === "id" ? "The student ID" : "The name"}, the work, the recordings, the scores and your comment go at once.{" "}
            {check.entry === "link" ? "After that, the student can start again with the code while the check is open." : "After that, you can put the student on the class list again."}
          </p>
          <ActionForm
            action={deleteStudentAction.bind(null, pid)}
            className="mt-4 space-y-3"
            confirm={`Delete ${participant.label} and everything they sent? This can't be undone.`}
          >
            <Submit busy="Deleting…" className="btn btn-quiet">
              Delete this student
            </Submit>
            <FormMessage />
          </ActionForm>
        </section>
        </div>
      </main>
    </>
  );
}
