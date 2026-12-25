import type { Metadata } from "next";
import Link from "next/link";
import { ownCheck } from "@/lib/access";
import { hasPreview, readRubric, readTemplates } from "@/lib/checks";
import { updateCheckAction } from "../../actions";
import { CheckForm } from "../../check-form";
import { TemplateEditor } from "./template-editor";

export const metadata: Metadata = { title: "Settings and questions" };

export default async function EditCheckPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ step?: string }>;
}) {
  const { check } = await ownCheck((await params).id);
  const draft = check.status === "draft";
  const questions = draft && (await searchParams).step === "questions";
  const tab = (active: boolean) =>
    `inline-flex min-h-11 items-center border-b-4 px-1 no-underline ${active ? "border-book font-semibold text-ink" : "border-transparent"}`;

  return (
    <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-5 py-8">
      <p>
        <Link href={`/checks/${check.id}`}>Back to {check.title}</Link>
      </p>
      <h1 className="mt-4 text-3xl">{questions ? "Questions" : "Settings"}</h1>
      {draft ? (
        <nav aria-label="Parts of this check" className="mt-4 flex gap-6 border-b border-rule">
          <Link href={`/checks/${check.id}/edit`} aria-current={questions ? undefined : "page"} className={tab(!questions)}>
            Settings
          </Link>
          <Link href={`/checks/${check.id}/edit?step=questions`} aria-current={questions ? "page" : undefined} className={tab(questions)}>
            Questions and preview
          </Link>
        </nav>
      ) : (
        <p className="mt-3 max-w-2xl">
          The number of questions, the times and the wording are fixed, because students have been told about them. A later
          close date opens a closed check again.
        </p>
      )}
      {questions ? (
        <div className="mt-8">
          <TemplateEditor
            checkId={check.id}
            initial={readTemplates(check)}
            count={check.questionCount}
            prompt={check.promptText}
            previewed={hasPreview(check)}
          />
        </div>
      ) : (
        <CheckForm
          action={updateCheckAction.bind(null, check.id)}
          fixed={!draft}
          submit="Save settings"
          values={{ ...check, rubric: readRubric(check) }}
        />
      )}
    </main>
  );
}
