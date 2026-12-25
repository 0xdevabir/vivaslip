import { randomBytes } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Tx } from "@/db/client";
import { draws, participants, type Check, type Draw, type Participant } from "@/db/schema";
import { METHOD, drawCount, drawKey, drawOrder, listHash } from "./draw";
import { newId } from "./ids";
import { MAX_STUDENTS, labelField, labelKey } from "./students";

export type LineProblem = { line: number; text: string; why: string };

/** One name or ID per line. Every line that is left out is reported with its number. */
export function readList(text: string, kind: Check["labelKind"], known: ReadonlySet<string>): { labels: string[]; problems: LineProblem[] } {
  const lines = text.replace(/\r\n?/g, "\n").trimEnd().split("\n");
  const firstLine = new Map<string, number>();
  const labels: string[] = [];
  const problems: LineProblem[] = [];
  if (lines.length === 1 && !lines[0]!.trim()) return { labels, problems };
  lines.forEach((raw, i) => {
    const line = i + 1;
    const skip = (why: string) => problems.push({ line, text: raw.trim().slice(0, 80), why });
    if (!raw.trim()) return skip("Empty line");
    const label = labelField(kind).safeParse(raw);
    if (!label.success) return skip(label.error.issues[0]?.message ?? "This can't be read");
    const key = labelKey(label.data);
    const before = firstLine.get(key);
    if (before) return skip(`The same as line ${before}`);
    firstLine.set(key, line);
    if (known.has(key)) return skip("Already on the list");
    labels.push(label.data);
  });
  return { labels, problems };
}

export type AddResult = { added: number; problems: LineProblem[] } | { error: string };

export function addToList(check: Check, text: string, now = Date.now()): AddResult {
  if (check.entry !== "list" || check.status === "draft") return { error: "Open the check first, then add your class list." };
  if (check.isDemo) return { error: "The demo class has made-up students only. Create a check for your own class." };
  if (text.length > 60_000) return { error: "This is too much text for a class list." };
  return getDb().transaction((tx): AddResult => {
    const known = tx.select({ key: participants.labelKey }).from(participants).where(eq(participants.checkId, check.id)).all();
    const { labels, problems } = readList(text, check.labelKind, new Set(known.map((row) => row.key)));
    if (!labels.length) return problems.length ? { added: 0, problems } : { error: "Paste at least one line." };
    if (known.length + labels.length > MAX_STUDENTS)
      return { error: `A check has room for ${MAX_STUDENTS} students. This would make ${known.length + labels.length}. Nothing was added.` };
    for (const label of labels)
      tx.insert(participants).values({ id: newId(), checkId: check.id, label, labelKey: labelKey(label), status: "not_invited", createdAt: now }).run();
    return { added: labels.length, problems };
  });
}

/** Without an id, everyone who is not invited yet. */
export function invite(check: Check, participantId?: string): number {
  return getDb()
    .update(participants)
    .set({ status: "invited" })
    .where(
      and(
        eq(participants.checkId, check.id),
        eq(participants.status, "not_invited"),
        participantId === undefined ? undefined : eq(participants.id, participantId),
      ),
    )
    .run().changes;
}

/** Someone agreed, asked for another way, or has a talk planned. */
function anyoneStarted(db: Tx, checkId: string): boolean {
  return (
    db
      .select({ one: sql`1` })
      .from(participants)
      .where(
        and(
          eq(participants.checkId, checkId),
          sql`(${participants.status} not in ('not_invited', 'invited') or ${participants.agreedAt} is not null or ${participants.otherWayRequestedAt} is not null or ${participants.answerMode} <> 'audio' or ${participants.timeFactor} <> 1)`,
        ),
      )
      .limit(1)
      .get() !== undefined
  );
}
export const canDraw = (checkId: string): boolean => !anyoneStarted(getDb(), checkId);

export const percentField = z.coerce
  .number("Write a whole number from 1 to 100.")
  .int("Write a whole number from 1 to 100.")
  .min(1, "Write a whole number from 1 to 100.")
  .max(100, "Write a whole number from 1 to 100.");

export type DrawResult = { ok: true; draw: Draw } | { ok: false; status: 409 | 400; error: string };

export function makeDraw(check: Check, percent: number, now = Date.now(), seedHex = randomBytes(16).toString("hex")): DrawResult {
  return getDb().transaction((tx): DrawResult => {
    if (anyoneStarted(tx, check.id)) return { ok: false, status: 409, error: "A student has started, so the draw can't be done again." };
    const list = tx.select({ id: participants.id, labelKey: participants.labelKey }).from(participants).where(eq(participants.checkId, check.id)).all();
    if (!list.length) return { ok: false, status: 400, error: "Add your class list first." };
    const order = drawOrder(seedHex, list).map((student) => student.id);
    const drawn = drawCount(list.length, percent);
    const chosen = order.slice(0, drawn);
    tx.update(participants).set({ status: "not_invited" }).where(eq(participants.checkId, check.id)).run();
    tx.update(participants).set({ status: "invited" }).where(and(eq(participants.checkId, check.id), inArray(participants.id, chosen))).run();
    const draw = tx
      .insert(draws)
      .values({
        id: newId(),
        checkId: check.id,
        seedHex,
        percent,
        listSha256: listHash(list.map((student) => student.labelKey)),
        listed: list.length,
        drawn,
        // Ids only, so a deleted student's name is not left behind here.
        resultJson: JSON.stringify(order),
        methodVersion: METHOD,
        createdAt: now,
      })
      .returning()
      .get();
    return { ok: true, draw };
  });
}

export const listDraws = (checkId: string): Draw[] =>
  getDb().select().from(draws).where(eq(draws.checkId, checkId)).orderBy(desc(draws.createdAt), desc(sql`rowid`)).all();

/** Everything needed to do the draw again somewhere else. */
export function drawRecord(check: Pick<Check, "title">, draw: Draw, students: readonly Participant[]): string {
  const byId = new Map(students.map((student) => [student.id, student]));
  const order = (JSON.parse(draw.resultJson) as string[]).map((id, i) => {
    const student = byId.get(id);
    const who = student ? `${student.label}  ${drawKey(draw.seedHex, student.labelKey)}` : "(deleted)";
    return `${i + 1}. ${who}${i < draw.drawn ? "  chosen" : ""}`;
  });
  return [
    `Random draw for: ${check.title}`,
    `Time: ${new Date(draw.createdAt).toISOString()}`,
    `On the list: ${draw.listed}. Share: ${draw.percent}%. Chosen: ${draw.drawn}.`,
    `Seed: ${draw.seedHex}`,
    `SHA-256 of the list: ${draw.listSha256}`,
    `Method ${draw.methodVersion}: write each name or ID in small letters with single spaces. Take HMAC-SHA256 of it, with the 16 bytes of the seed as the key. Sort by the result. The first ${draw.drawn} are chosen: the share of the list, rounded up, at least 1.`,
    "",
    ...order,
  ].join("\n");
}

export const invitedCount = (students: readonly Participant[]): number => students.filter((s) => s.status !== "not_invited").length;


/** What the latest draw said about one student. Null when there was none, or the student joined the list later. */
export function drawOutcome(checkId: string, participantId: string): "chosen" | "not_chosen" | null {
  const draw = listDraws(checkId)[0];
  const place = draw ? (JSON.parse(draw.resultJson) as string[]).indexOf(participantId) : -1;
  if (!draw || place < 0) return null;
  return place < draw.drawn ? "chosen" : "not_chosen";
}
