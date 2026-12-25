import { ActionForm, Submit } from "@/components/form";
import type { Check } from "@/db/schema";
import { readRubric } from "@/lib/checks";
import type { Overview } from "@/lib/results";
import { shareAction } from "../actions";

/** Counts for the whole check, the file, and sharing. Never a list of who did badly. */
export function Results({ check, facts, coming }: { check: Check; facts: Overview; coming: number }) {
  const { invited, started, finished, marked } = facts;
  const answers = facts.scores.reduce((sum, n) => sum + n, 0);
  const shared = check.feedbackReleasedAt !== null;
  return (
    <section className="mt-8 max-w-3xl" aria-labelledby="results-title">
      <h2 id="results-title" className="text-2xl">
        So far
      </h2>
      <dl className="mt-4 grid grid-cols-2 border-y-2 border-ink sm:grid-cols-4">
        {[
          ["Invited", invited],
          ["Started", started],
          ["Finished", finished],
          ["Marked", marked],
        ].map(([name, value]) => (
          <div key={name} className="flex items-baseline justify-between gap-3 border-rule py-2.5 pr-6 max-sm:nth-[n+3]:border-t sm:block">
            <dt>{name}</dt>
            <dd className="tnum text-3xl font-bold">{value}</dd>
          </div>
        ))}
      </dl>
      {coming ? (
        <p className="mt-3">
          {coming === 1 ? "1 finished student has" : `${coming} finished students have`} a recording that has not arrived yet. You can mark
          them when it arrives, or after one day without it.
        </p>
      ) : null}
      {answers ? (
        <>
          <h3 className="mt-7 text-lg">Your scores, by answer</h3>
          <table className="mt-2 w-full border-collapse text-left">
            <thead className="sr-only">
              <tr>
                <th>Score</th>
                <th>Answers</th>
              </tr>
            </thead>
            <tbody>
              {readRubric(check).map((name, i) => (
                <tr key={i} className="border-b border-rule">
                  <th scope="row" className="w-1/2 py-2 pr-4 font-normal [overflow-wrap:anywhere]">
                    <span className="tnum mr-3 font-semibold">{i + 1}</span>
                    {name}
                  </th>
                  <td className="py-2">
                    <span className="flex items-center gap-3">
                      <span className="tnum w-8 shrink-0 text-right">{facts.scores[i]}</span>
                      <span aria-hidden className="h-3 flex-1">
                        <span className="block h-full bg-book" style={{ width: `${((facts.scores[i] ?? 0) / answers) * 100}%` }} />
                      </span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
      {marked || shared ? (
        <div className="mt-6 flex flex-wrap items-start gap-3">
          <ActionForm
            action={shareAction.bind(null, check.id, !shared)}
            confirm={
              shared
                ? "Stop sharing? Students no longer see their marks and comments."
                : "Share feedback? Every marked student sees their own marks and your comment at their private link. Students you mark later see theirs as soon as you save."
            }
          >
            <Submit className={shared ? "btn btn-quiet" : "btn"}>{shared ? "Stop sharing feedback" : "Share feedback with students"}</Submit>
          </ActionForm>
          <a href={`/checks/${check.id}/export.csv`} download className="btn btn-quiet">
            Download results (CSV)
          </a>
          <p className="basis-full text-[0.9375rem] text-soft">
            {shared
              ? "Feedback is shared. Each marked student sees their own marks and your comment, at their private link."
              : "Students see only that their work has arrived. They see their marks and your comment after you share them."}{" "}
            “Talk in person” and the notes about an answer are never shown to them.
          </p>
        </div>
      ) : finished ? (
        <a href={`/checks/${check.id}/export.csv`} download className="btn btn-quiet mt-6">
          Download results (CSV)
        </a>
      ) : null}
    </section>
  );
}
