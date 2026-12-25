/** One question as the student sees it: their own sentence, marked, then the question. */
export type Shown = { text: string; before: string; passage: string | null; after: string };

export function Passage({ shown, source = "From your work" }: { shown: Shown; source?: string }) {
  return (
    <>
      {shown.passage !== null ? (
        <>
          <p className="text-[0.9375rem] text-soft">{source}</p>
          <blockquote className="mt-1 font-serif leading-8 text-soft [overflow-wrap:anywhere]">
            {shown.before}
            <mark className="marked marked-sweep box-decoration-clone text-ink">{shown.passage}</mark>
            {shown.after}
          </blockquote>
        </>
      ) : (
        <p className="text-[0.9375rem] text-soft">About your whole work</p>
      )}
      <h2 className="mt-5 scroll-mb-4 text-question font-semibold outline-none" tabIndex={-1} data-question>
        {shown.text}
      </h2>
    </>
  );
}
