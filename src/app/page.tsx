import Link from "next/link";
import { Wordmark } from "@/components/wordmark";
import { estimateSeconds, minutesAndSeconds } from "@/lib/marking";
import { QuestionMaker } from "./question-maker";

const STEPS = [
  [
    "You share one link",
    "Set the number of questions and the times, look at a preview, and give your class a link or a code. Or pick students at random from a class list.",
  ],
  [
    "Students explain their own work",
    "They paste their text, see one question at a time, and answer aloud before the time runs out. No account, no app, on a phone or a laptop.",
  ],
  [
    "You listen and give the marks",
    "Each answer plays next to the sentence it is about. Score with one key and go on. You choose when students see your feedback.",
  ],
];

const NOT = [
  ["VivaSlip is not a detector", "It says nothing about who wrote a text. You hear a student explain it, and you decide what that is worth."],
  ["No automatic marks", "The app picks sentences and keeps the time. Every score and every comment is yours."],
  ["No camera and no screen watching", "It records sound while a question is open, and nothing else. A student could still read from another screen."],
  ["No dead end for a student who can't record", "They can ask for another way without giving a reason: typed answers, more time, or a talk with you."],
];

export default function Home() {
  return (
    <>
      <div className="cover">
        <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-6 px-5 pt-3">
          <Wordmark light />
          <nav aria-label="Site" className="flex gap-x-6">
            <Link href="/schools" className="inline-flex min-h-11 items-center text-sheet">
              For your school
            </Link>
            <Link href="/login" className="inline-flex min-h-11 items-center text-sheet">
              Log in
            </Link>
          </nav>
        </header>
        <div className="mx-auto grid w-full max-w-6xl items-end gap-x-14 gap-y-6 px-5 pb-32 pt-10 sm:pt-14 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <h1 className="text-[clamp(2.75rem,1.6rem+5.4vw,5.75rem)] leading-[0.98]! tracking-[-0.02em]">Hear them explain it.</h1>
          <div className="lg:pb-2">
            <p className="text-xl">
              Students answer a few spoken questions about the work they handed in. You listen and mark when it suits you.
            </p>
            <Link href="/signup" className="btn btn-quiet mt-6 border-sheet!">
              Create a check
            </Link>
          </div>
        </div>
      </div>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-5 pb-20">
        <div className="-mt-20">
          <QuestionMaker />
        </div>

        <section aria-labelledby="how" className="mt-20">
          <h2 id="how" className="text-3xl">
            How it works
          </h2>
          <ol className="mt-6 grid border-t-2 border-ink lg:grid-cols-3 lg:gap-x-10">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="flex gap-4 border-b border-rule py-5 lg:border-b-0">
                <span className="tnum text-3xl font-bold leading-none text-book">{i + 1}</span>
                <div>
                  <h3 className="text-xl">{title}</h3>
                  <p className="mt-2">{text}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-6 max-w-3xl">
            Three questions with 60 seconds for each answer, played at one and a half times the speed, plus 15 seconds a question to score, add up
            to {minutesAndSeconds(estimateSeconds(3, 60))} a student. That is a sum, not a measurement: your own marking may take longer.
          </p>
        </section>

        <section aria-labelledby="not" className="mt-20">
          <h2 id="not" className="text-3xl">
            What it does not do
          </h2>
          <dl className="mt-6 max-w-4xl border-t-2 border-ink">
            {NOT.map(([title, text]) => (
              <div key={title} className="gap-10 border-b border-rule py-4 sm:grid sm:grid-cols-[17rem_1fr]">
                <dt className="text-lg font-semibold leading-snug">{title}</dt>
                <dd className="mt-1 sm:mt-0">{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="start" className="mt-20 max-w-3xl">
          <h2 id="start" className="text-3xl">
            Recordings of students are serious data
          </h2>
          <p className="mt-4">
            VivaSlip runs on one server, with no outside services. Each student reads what is recorded and when it is deleted before they agree,
            and on that date the recordings are gone. Ask your school before you use it, and show them <Link href="/schools">the facts about data</Link>.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Link href="/signup" className="btn">
              Create a check
            </Link>
            <p>After you create an account, you can also load a demo class.</p>
          </div>
        </section>
      </main>
    </>
  );
}
