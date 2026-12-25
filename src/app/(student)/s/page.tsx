import type { Metadata } from "next";
import Link from "next/link";
import { LocalTime } from "@/components/local-time";
import { Notice } from "@/components/notice";
import { StartOfScreen } from "@/components/start-of-screen";
import { StudentPage } from "@/components/student-page";
import { currentStudent } from "@/lib/access";
import { isGone, questionList, settle } from "@/lib/answers";
import { isOpen } from "@/lib/checks";
import { drawOutcome } from "@/lib/class-list";
import { feedbackFor } from "@/lib/results";
import { studentLink } from "@/lib/student-links";
import { timesFor } from "@/lib/timing";
import { MAX_CHARACTERS, WORDS, noticeFacts } from "@/lib/students";
import { isAsking } from "@/lib/words";
import { agreeAction } from "../actions";
import { AskForAnotherWay, FeedbackSheet, PrivateLink, Sheet, StopAndDelete } from "./parts";
import { Session } from "./session";
import { TypedSession } from "./typed-session";
import { ClearDevice, Uploads } from "./uploads";
import { WorkForm } from "./work-form";

export const metadata: Metadata = { title: "Your page" };

export default async function StudentHome({ searchParams }: { searchParams: Promise<{ link?: string }> }) {
  const wrong = (await searchParams).link === "wrong";
  let student = wrong ? null : await currentStudent();
  if (student) {
    settle({ participantId: student.participant.id });
    student = await currentStudent();
  }
  if (!student) {
    return (
      <StudentPage title={wrong ? "This link doesn't work" : "Open your private link"}>
        <Sheet title="What to do">
          <p>
            {wrong
              ? "Check that you copied the whole link. If your teacher has sent you a newer one, use that."
              : "This device doesn't know you yet. Open the private link you saved, or the one your teacher sent you."}
          </p>
          <p>
            Starting for the first time? <Link href="/c">Enter the code from your teacher</Link>
          </p>
        </Sheet>
      </StudentPage>
    );
  }

  const { check, participant, teacherName } = student;
  const open = isOpen(check);
  const asked = isAsking(participant);
  const typed = participant.answerMode === "typed";
  const talk = (
    <Sheet title="You will talk with your teacher">
      <p>{teacherName} will ask you the questions in person. There is nothing to record or send here.</p>
    </Sheet>
  );
  const longer = participant.timeFactor === 1 ? "" : `${participant.timeFactor} times the usual time`;
  const chosen =
    participant.answerMode === "in_person" || (!longer && !typed) || (typed && !longer && check.allowTypedForAll) ? null : (
      <p className="notice mb-6">
        {typed ? `You type your answers instead of recording them${longer ? `, with ${longer}` : ""}.` : `You have ${longer} to think and answer.`}{" "}
        {teacherName} chose this for you.
      </p>
    );
  const link = <PrivateLink link={studentLink(participant)} />;

  const body = () => {
    if (isGone(participant) && !["not_invited", "stopped", "submitted"].includes(participant.status))
      return (
        <Sheet title="Your work is deleted">
          <ClearDevice participantId={participant.id} />
          <p>
            The date you were told has passed, so what you sent is deleted. If you still want to take part, ask {teacherName} to let you
            start again.
          </p>
        </Sheet>
      );
    switch (participant.status) {
      case "not_invited":
        return (
          <Sheet title="You don't need to do anything">
            <p>
              {drawOutcome(check.id, participant.id) === null
                ? "You are not taking part in this check."
                : "For this check, some students were chosen at random. You were not one of them."}
            </p>
          </Sheet>
        );
      case "stopped":
        return (
          <Sheet title="You stopped, and your work is deleted">
            <ClearDevice participantId={participant.id} />
            <p>The text and answers you sent are gone from this server. If you want to take part after all, ask your teacher.</p>
          </Sheet>
        );
      case "invited":
        if (participant.answerMode === "in_person") return talk;
        if (!open)
          return (
            <Sheet title="This check has closed">
              <p>Nothing new can be sent. Ask {teacherName} if you still want to take part.</p>
            </Sheet>
          );
        if (participant.agreedAt === null)
          return (
            <>
              {asked ? (
                <div className="mb-6">
                  <Sheet title="Your teacher has been asked">
                    <p>
                      {teacherName} can see that you need another way to answer. We didn&apos;t ask why. When they have
                      chosen something, it appears on this page, so come back with your private link.
                    </p>
                    <p>Changed your mind? You can still agree below and {typed ? "type" : "record"} your answers.</p>
                  </Sheet>
                  {link}
                </div>
              ) : (
                chosen
              )}
              {drawOutcome(check.id, participant.id) === "chosen" ? <p className="notice mb-6">You were chosen at random for this check.</p> : null}
              <Notice
                action={agreeAction}
                facts={noticeFacts(check, participant)}
                teacher={teacherName}
                contact={check.contact}
                labelKind={check.labelKind}
                askLabel={false}
                asked={asked}
              />
            </>
          );
        return (
          <>
            {chosen}
            <WorkForm min={WORDS.min} max={WORDS.max} maxCharacters={MAX_CHARACTERS} />
            <StopAndDelete label={participant.label} />
          </>
        );
      case "awaiting_approval":
        if (participant.answerMode === "in_person") return talk;
        return (
          <>
            <Sheet title="Your teacher is checking your questions">
              <p>
                Your work has arrived. {teacherName} looks at the questions first. Come back to this page with your private
                link before <LocalTime ms={check.closesAt} time />.
              </p>
            </Sheet>
            {link}
            <StopAndDelete label={participant.label} />
          </>
        );
      case "submitted": {
        const feedback = feedbackFor(check, participant);
        if (feedback)
          return (
            <>
              <Uploads participantId={participant.id} items={questionList(participant.id)} />
              <FeedbackSheet feedback={feedback} teacher={teacherName} />
              {link}
            </>
          );
        if (participant.answerMode === "in_person")
          return (
            <>
              <Sheet title="You are finished">
                <p>{teacherName} has asked you the questions in person.</p>
                <p>If your teacher shares feedback, you will find it on this page. Keep your private link until then.</p>
              </Sheet>
              {link}
            </>
          );
        const items = questionList(participant.id);
        const count = items.filter((item) => item.status === "committed" || item.status === "saved").length;
        return (
          <>
            <Uploads participantId={participant.id} items={items} />
            <Sheet title={count ? "You are finished" : "This check has ended"}>
              <p>
                {count === items.length
                  ? `You answered ${count} of ${items.length} questions. ${teacherName} goes through them next.`
                  : `You answered ${count} of ${items.length} questions. Ask your teacher about the others. They can give you another question.`}
              </p>
              <p>If your teacher shares feedback, you will find it on this page. Keep your private link until then.</p>
            </Sheet>
            {link}
          </>
        );
      }
      default: {
        if (participant.answerMode === "in_person") return talk;
        const items = questionList(participant.id);
        if (!open && !items.some((item) => item.status === "shown" || item.status === "recording"))
          return (
            <Sheet title="This check has closed">
              <p>No new question can be shown. Ask {teacherName} if you still want to answer.</p>
            </Sheet>
          );
        const times = timesFor(check, participant.timeFactor);
        const props = { participantId: participant.id, items, thinkMs: times.thinkMs, answerMs: typed ? times.typedMs : times.answerMs };
        return (
          <>
            {asked ? (
              <p className="notice mb-6">
                {teacherName} can see that you need another way to answer. It appears on this page when they have chosen
                something. You can still {typed ? "type" : "record"} your answers if you like.
              </p>
            ) : (
              chosen
            )}
            {typed ? null : <Uploads participantId={participant.id} items={items} />}
            {typed ? <TypedSession {...props} /> : <Session {...props} />}
            <div className="around">
              {link}
              {typed && !asked ? (
                <div className="mt-6">
                  <AskForAnotherWay>I can&apos;t type my answers</AskForAnotherWay>
                </div>
              ) : null}
              <StopAndDelete label={participant.label} />
            </div>
          </>
        );
      }
    }
  };

  return (
    <StudentPage
      title={check.title}
      demo={check.isDemo}
      lines={[
        { name: check.labelKind === "id" ? "Student ID" : "Name", value: participant.label },
        { name: "Teacher", value: teacherName },
        { name: open ? "Closes" : "Closed", value: <LocalTime ms={check.closesAt} time /> },
      ]}
    >
      <StartOfScreen screen={participant.status === "in_progress" ? "ready" : `${participant.status} ${participant.agreedAt !== null}`} />
      {body()}
    </StudentPage>
  );
}
