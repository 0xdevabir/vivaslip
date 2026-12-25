import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Wordmark } from "@/components/wordmark";
import { operatorContact } from "@/lib/env";
import { RECORD_DAYS } from "@/lib/retention";

export const metadata: Metadata = {
  title: "For your school",
  description: "What VivaSlip stores about students, who can reach it, when it is deleted, and what the app does not do.",
};

const STORED = [
  ["The student's name or ID", "The student types it, or the teacher adds a class list. The teacher chooses which of the two is asked for."],
  ["The student's text", "The student pastes it, or opens a file. A file is read in the browser: only its text is sent."],
  ["The answers", "A sound recording for each question, or typed text. With each one: when it was given and how long it took."],
  ["Scores and a comment", "The teacher writes them. The app gives no scores of its own."],
  ["Consent", "When the student agreed, and which version of the notice they read. If they ask for another way to answer, that they asked. Never why."],
  ["The teacher's account", "Name, email address and a scrambled (hashed) password."],
];

const DELETED = [
  [
    "Recordings, texts, questions and typed answers",
    "On the date in the notice the student agreed to: 7 to 180 days after the check closes, as the teacher chose. From that moment nobody can play a recording. The files are removed within the next hour while the server is running.",
  ],
  ["Names, scores and comments", `When the teacher deletes the check, or ${RECORD_DAYS} days after it closed.`],
  ["Earlier", "A teacher can delete a student, a check or the whole account at any time, files included. A student can stop and delete everything they sent, until their last answer."],
  ["Never later", "Once a student has agreed to a date, the teacher can bring it forward but not push it back."],
];

export default async function SchoolsPage() {
  await connection();
  const contact = operatorContact();
  return (
    <>
      <header className="cover">
        <div className="mx-auto w-full max-w-5xl px-5 pb-10 pt-3">
          <Wordmark light />
          <div className="cover-label mt-4 max-w-2xl px-7 pb-8 pt-7">
            <h1 className="text-3xl sm:text-4xl">For your school</h1>
            <p className="mt-3 text-lg">
              The facts about student data in VivaSlip, for the people who decide whether a teacher may use it.
            </p>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-5 pb-20 pt-10">
        <div className="max-w-3xl space-y-12">
          <section aria-labelledby="does">
            <h2 id="does" className="text-2xl">
              What it does
            </h2>
            <p className="mt-3">
              A student sends a text they wrote. The app picks sentences from it with fixed rules and asks a few questions about them. The
              student answers aloud, within a time limit. The teacher listens and gives the marks. It runs in the browser: there is no app to
              install, and students need no account.
            </p>
          </section>

          <Facts id="stored" title="What is stored" rows={STORED}>
            <p>
              All of it is in two places on the one server that runs this copy of VivaSlip: a database file, and a folder with the recordings.
              Until a recording has arrived there, it is also stored on the student&apos;s device.
            </p>
          </Facts>

          <section aria-labelledby="reach">
            <h2 id="reach" className="text-2xl">
              Who can reach it
            </h2>
            <ul className="mt-3 list-disc space-y-2 pl-5">
              <li>The teacher who made the check, after logging in. Other teachers on the same server can&apos;t.</li>
              <li>
                Each student sees their own page through a private link: the state of their answers and, if the teacher shares it, the feedback.
                Anyone who gets that link can open the page. It doesn&apos;t play recordings.
              </li>
              <li>
                The people who run the server can technically open the files. VivaSlip does not encrypt them itself, so ask whether the disk is
                encrypted.
              </li>
            </ul>
            <p className="mt-4">
              Nothing is sent to an outside service: no AI service, no analytics, no advertising, no fonts or scripts from elsewhere. The app sets
              one cookie, to know who is logged in or which student&apos;s page is open.
            </p>
          </section>

          <Facts id="deleted" title="When it is deleted" rows={DELETED}>
            <p>
              Deletion does not reach backups made by the people who run the server, or results a teacher has downloaded. Those need their own
              rule.
            </p>
          </Facts>

          <section aria-labelledby="not">
            <h2 id="not" className="text-2xl">
              What it does not do
            </h2>
            <ul className="mt-3 list-disc space-y-2 pl-5">
              <li>It does not detect cheating or AI, and gives no opinion about who wrote a text.</li>
              <li>It does not mark, rank or compare students.</li>
              <li>It does not recognise anyone by their voice, and does not turn speech into text.</li>
              <li>It does not film students, watch their screen or lock their browser.</li>
              <li>It is not for students under 13.</li>
            </ul>
            <p className="mt-4">
              A student who can&apos;t record, or would rather not, can ask for another way. The teacher can then offer typed answers, more time, or
              a talk in person.
            </p>
          </section>

          <section aria-labelledby="ask" className="sheet p-6 sm:p-8">
            <h2 id="ask" className="text-2xl">
              Questions to settle before a class uses it
            </h2>
            <ol className="mt-4 list-decimal space-y-2.5 pl-6">
              <li>Who runs this server, in which country, and under what agreement with the school?</li>
              <li>Is the address https, and is the disk encrypted? Who can log in to the machine?</li>
              <li>Are there backups, and how long are they kept?</li>
              <li>Do the web server&apos;s own logs keep network addresses or page addresses, and for how long?</li>
              <li>May teachers record students&apos; voices for marking? Do parents have to be told or asked, and from what age not?</li>
              <li>How many days should recordings be kept? A mark that is questioned later may need them.</li>
              <li>What does a student do who does not want to be recorded?</li>
            </ol>
            <p className="mt-5">
              This page supports your school&apos;s own approval process. It does not replace it, it is not legal advice, and it makes no claim that a
              particular law is met.
            </p>
          </section>

          <section aria-labelledby="contact">
            <h2 id="contact" className="text-2xl">
              Who runs this copy
            </h2>
            <p className="mt-3 [overflow-wrap:anywhere]">
              {contact ? (
                <>
                  Questions about this server go to <strong>{contact}</strong>. Questions about one check go to the teacher.
                </>
              ) : (
                "The people who run this server have not given a contact address here. Ask the teacher who sent you this page."
              )}
            </p>
            <p className="mt-6">
              <Link href="/">What VivaSlip is, with example questions</Link>
            </p>
          </section>
        </div>
      </main>
    </>
  );
}

function Facts({ id, title, rows, children }: { id: string; title: string; rows: string[][]; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="text-2xl">
        {title}
      </h2>
      <dl className="mt-4 border-t-2 border-ink">
        {rows.map(([name, text]) => (
          <div key={name} className="gap-6 border-b border-rule py-3 sm:grid sm:grid-cols-[13rem_1fr]">
            <dt className="font-semibold">{name}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4">{children}</div>
    </section>
  );
}
