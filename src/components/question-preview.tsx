import { oneLine, type GeneratedQuestion } from "@/lib/questions";

/** One question as it is shown everywhere: the student's sentence, marked, then the question. */
export function QuestionCard({ text, question, sweep = false }: { text: string; question: GeneratedQuestion; sweep?: boolean }) {
  return (
    <div>
      {question.start !== null && question.end !== null ? (
        <blockquote className="mb-2 font-serif leading-8">
          <mark className={`marked box-decoration-clone ${sweep ? "marked-sweep" : ""}`}>{oneLine(text.slice(question.start, question.end))}</mark>
        </blockquote>
      ) : (
        <p className="mb-2 text-[0.9375rem] text-soft">About the whole work</p>
      )}
      <p className="text-lg font-semibold leading-snug">{question.text}</p>
    </div>
  );
}
