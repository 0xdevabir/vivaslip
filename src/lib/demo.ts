import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { answers, checks, participants, questions, submissions, type Participant, type Teacher } from "@/db/schema";
import { removeAudio, writeAudio } from "./audio-store";
import { DAY, createCheck, readTemplates, templatesHash } from "./checks";
import { DIAGRAM, HANDWASHING, VACCINATION } from "./demo-texts";
import { maxStorageBytes } from "./env";
import { newId } from "./ids";
import { DEFAULT_RUBRIC } from "./marking";
import { countWords, generate, prepareText } from "./questions";
import { SAMPLE_TEXT } from "./questions/sample";
import { NOTICE_VERSION, insertQuestions, labelKey } from "./students";
import { storedBytes } from "./upload";

/** A made-up class to look around in. Every name says demo, and the recordings are tones. */

const MINUTE = 60_000;
const RATE = 8000;
/** A slow, quiet scale. Nobody could take it for a voice. */
const NOTES = [262, 294, 330, 392, 440, 392, 330, 294];

/** Soft tones as a WAV file: 8000 samples a second, one byte each. */
export function toneFile(seconds: number, shift = 0): Uint8Array<ArrayBuffer> {
  const size = Math.round(seconds * RATE);
  const file = Buffer.alloc(44 + size);
  file.write("RIFF", 0, "latin1");
  file.writeUInt32LE(36 + size, 4);
  file.write("WAVEfmt ", 8, "latin1");
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(RATE, 24);
  file.writeUInt32LE(RATE, 28);
  file.writeUInt16LE(1, 32);
  file.writeUInt16LE(8, 34);
  file.write("data", 36, "latin1");
  file.writeUInt32LE(size, 40);
  const note = RATE * 0.8;
  for (let i = 0; i < size; i++) {
    const at = i % note;
    const loud = Math.min(1, at / 400, (note - at) / 3200);
    const pitch = NOTES[(Math.floor(i / note) + shift) % NOTES.length]!;
    file[44 + i] = Math.round(128 + 38 * loud * Math.sin((2 * Math.PI * pitch * i) / RATE));
  }
  return new Uint8Array(file);
}

type DemoStudent = { name: string; text?: string; seconds?: number[]; typed?: string[]; asks?: boolean };
const STUDENTS: DemoStudent[] = [
  { name: "Maya (demo)", text: SAMPLE_TEXT, seconds: [21, 26, 18] },
  { name: "Tom (demo)", text: HANDWASHING, seconds: [24, 15, 29] },
  { name: "Ines (demo)", text: DIAGRAM, seconds: [12, 23, 20] },
  {
    name: "Kofi (demo)",
    text: VACCINATION,
    typed: [
      "The law said that every baby had to get the smallpox jab before it was about three months old. It was the parents who had to make sure of it.",
      "The law told parents what to do, but no office had the job of checking. So nobody noticed when a family did nothing, and nothing happened to them.",
      "I wanted to see if they disagreed about the facts or about who decides. If I had only read the marchers, I would have thought it was all about safety. I think newspapers from the time would have shown me more ordinary people.",
    ],
  },
  { name: "Lena (demo)", asks: true },
  { name: "Noor (demo)" },
];

export function loadDemo(teacher: Teacher, now = Date.now()): { id: string } | { error: string } {
  const db = getDb();
  if (db.select({ id: checks.id }).from(checks).where(and(eq(checks.teacherId, teacher.id), eq(checks.isDemo, true))).get())
    return { error: "You already have a demo class. Delete it first if you want a new one." };
  const sounds = STUDENTS.flatMap((student) => (student.seconds ?? []).map((seconds, i) => toneFile(seconds, i * 3)));
  if (storedBytes() + sounds.reduce((sum, file) => sum + file.length, 0) > maxStorageBytes())
    return { error: "There is no room on the server for the demo recordings." };

  const written: string[] = [];
  try {
    return db.transaction((tx) => {
      const start = now - 2 * DAY;
      const check = createCheck(
        teacher,
        {
          title: "Essay 2, health in the 1800s",
          promptText: "",
          labelKind: "name",
          entry: "list",
          questionCount: 3,
          thinkSeconds: 30,
          answerSeconds: 60,
          questionMode: "auto",
          allowTypedForAll: false,
          contact: teacher.email,
          closesAt: now + 7 * DAY,
          retentionDays: 7,
          rubric: [...DEFAULT_RUBRIC],
        },
        start,
        tx,
      );
      const templates = readTemplates(check);
      // No confirmation about permission is stored: nobody real is recorded here.
      tx.update(checks)
        .set({ isDemo: true, status: "open", templatesPreviewedHash: templatesHash(templates) })
        .where(eq(checks.id, check.id))
        .run();

      STUDENTS.forEach((student, n) => {
        const done = Boolean(student.text);
        const at = start + (n + 1) * 47 * MINUTE;
        const row: typeof participants.$inferInsert & Pick<Participant, "id"> = {
          id: newId(),
          checkId: check.id,
          label: student.name,
          labelKey: labelKey(student.name),
          status: done ? "submitted" : "invited",
          answerMode: student.typed ? "typed" : "audio",
          otherWayRequestedAt: student.asks ? at : null,
          noticeVersion: done ? NOTICE_VERSION : null,
          agreedAt: done ? at : null,
          deleteContentAt: done ? check.closesAt + check.retentionDays * DAY : null,
          submittedAt: done ? at + 9 * MINUTE : null,
          createdAt: start,
        };
        tx.insert(participants).values(row).run();
        if (!student.text) return;

        const text = prepareText(student.text);
        tx.insert(submissions).values({ participantId: row.id, text, wordCount: countWords(text), createdAt: at + 2 * MINUTE }).run();
        insertQuestions(tx, row.id, generate(text, { count: check.questionCount, seed: n + 1, templates }));
        const main = tx.select().from(questions).where(and(eq(questions.participantId, row.id), eq(questions.role, "main"))).orderBy(questions.position).all();
        main.forEach((question, i) => {
          const shownAt = at + (3 + 2 * i) * MINUTE;
          const answeredAt = shownAt + check.thinkSeconds * 1000;
          const seconds = student.seconds?.[i];
          const committedAt = answeredAt + (seconds ?? 50) * 1000;
          tx.update(questions)
            .set({ status: "saved", shownAt, recordStartedAt: answeredAt, deadlineAt: answeredAt + check.answerSeconds * 1000 })
            .where(eq(questions.id, question.id))
            .run();
          const base = { id: newId(), questionId: question.id, endedReason: "finished" as const, committedAt, uploadedAt: committedAt + 2000 };
          if (seconds === undefined) {
            tx.insert(answers).values({ ...base, kind: "typed", typedText: student.typed?.[i] ?? "" }).run();
            return;
          }
          const file = sounds.shift()!;
          const fileName = writeAudio(file);
          written.push(fileName);
          tx.insert(answers)
            .values({ ...base, kind: "audio", fileName, mime: "audio/wav", bytes: file.length, sha256: createHash("sha256").update(file).digest("hex"), durationMs: seconds * 1000 })
            .run();
        });
      });
      return { id: check.id };
    });
  } catch (error) {
    written.forEach(removeAudio);
    throw error;
  }
}
