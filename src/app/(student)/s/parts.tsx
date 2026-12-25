import { CopyButton } from "@/components/copy-button";
import { ActionForm, FormMessage, Submit } from "@/components/form";
import { askAction, stopAction } from "../actions";
import type { Feedback } from "@/lib/results";

export function Sheet({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="sheet px-5 py-6 sm:px-8 sm:py-8">
      <h2 className="text-2xl">{title}</h2>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

export function PrivateLink({ link }: { link: string }) {
  return (
    <section className="mt-6 border border-rule px-5 py-5 sm:px-8" aria-labelledby="link-title">
      <h2 id="link-title" className="text-lg">
        Save your private link
      </h2>
      <p className="mt-1">It brings you back to this page, also on another device. Anyone who has it can answer as you, so don&apos;t share it.</p>
      <p className="mt-3 select-all break-all border-b border-rule pb-2 text-[0.9375rem]">{link}</p>
      <div className="mt-3">
        <CopyButton text={link}>Copy my link</CopyButton>
      </div>
    </section>
  );
}

export function AskForAnotherWay({ children }: { children: React.ReactNode }) {
  return (
    <ActionForm action={askAction}>
      <Submit busy="Asking…" className="btn-text">
        {children}
      </Submit>
      <FormMessage />
    </ActionForm>
  );
}

export function StopAndDelete({ label }: { label: string }) {
  return (
    <ActionForm
      action={stopAction}
      className="mt-8 border-t border-rule pt-4"
      confirm="Stop and delete everything you sent? Your text and answers are removed at once and can't be brought back."
    >
      <Submit busy="Deleting…" className="btn-text">
        Stop and delete what I sent
      </Submit>
      <p className="text-[0.9375rem] text-soft">
        Your text and answers are removed at once. Your teacher still sees the name or ID {label}, and that you stopped.
      </p>
      <FormMessage />
    </ActionForm>
  );
}

export function FeedbackSheet({ feedback, teacher }: { feedback: Feedback; teacher: string }) {
  return (
    <Sheet title={`Feedback from ${teacher}`}>
      {feedback.comment ? <p className="whitespace-pre-wrap text-lg [overflow-wrap:anywhere]">{feedback.comment}</p> : null}
      <ol className="divide-y divide-rule border-y border-rule">
        {feedback.items.map((item, i) => (
          <li key={i} className="py-4 [overflow-wrap:anywhere]">
            <p className={item.text ? "" : "text-soft"}>{item.text || `Question ${i + 1}. The wording is deleted.`}</p>
            <p className="mt-1.5 font-semibold">{item.score === null ? "No mark" : `${item.score} of 4: ${item.name}`}</p>
          </li>
        ))}
      </ol>
      <p>If something here seems wrong to you, talk to {teacher}.</p>
    </Sheet>
  );
}
