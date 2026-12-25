import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { GET as audioRoute } from "@/app/api/audio/[answerId]/route";
import { PUT as uploadRoute } from "@/app/api/student/answers/[id]/audio/route";
import { getDb } from "@/db/client";
import { answers, participants, type Teacher } from "@/db/schema";
import { createSession } from "@/lib/accounts";
import { commitAnswer, questionList, showQuestion } from "@/lib/answers";
import { audioDir } from "@/lib/audio-store";
import { DAY } from "@/lib/checks";
import type { FileType } from "@/lib/recorder/format";
import { stopAndDelete } from "@/lib/retention";
import { studentToken } from "@/lib/student-links";
import { saveUpload } from "@/lib/upload";
import { freshCheck, freshStudent, openTestCheck, readyStudent, withTempData } from "./helpers";

withTempData();
const ORIGIN = "http://localhost:3104";
const HEADS = {
  "audio/webm": [0x1a, 0x45, 0xdf, 0xa3],
  "audio/mp4": [0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70],
  "audio/ogg": [0x4f, 0x67, 0x67, 0x53],
};
const sound = (mime: FileType = "audio/webm", size = 5000) => Buffer.concat([Buffer.from(HEADS[mime]), Buffer.alloc(size - HEADS[mime].length, 7)]);
const hash = (data: Buffer) => createHash("sha256").update(data).digest("hex");
/** Sent piece by piece. `during` happens when half of it has been read. */
const inPieces = (data: Buffer, during?: () => void) => {
  let at = 0;
  return new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (at >= data.length) return controller.close();
        if (at === 2000) during?.();
        controller.enqueue(new Uint8Array(data.subarray(at, at + 1000)));
        at += 1000;
      },
    },
    { highWaterMark: 0 },
  );
};
const files = () => fs.readdirSync(audioDir(), { recursive: true }).map(String).filter((name) => name.endsWith(".bin"));

/** A student whose first answer is fixed, and whose file is still to come. */
async function setUp(options: { data?: Buffer; mime?: FileType; sha?: string; now?: number } = {}) {
  const now = options.now ?? Date.now();
  const data = options.data ?? sound(options.mime);
  const { teacher, check } = await openTestCheck({}, now);
  const student = readyStudent(check, "Sam Lee", now);
  const who = () => ({ check: freshCheck(check.id), participant: freshStudent(student.id), teacherName: teacher.name });
  const questionId = questionList(student.id)[0]!.id;
  showQuestion(who(), questionId, now);
  const result = commitAnswer(
    who(),
    questionId,
    { kind: "audio", sha256: options.sha ?? hash(data), bytes: data.length, mime: options.mime ?? "audio/webm", durationMs: 20_000, reason: "finished" },
    now + 1000,
  );
  if (!result.ok || !result.answerId) throw new Error("not committed");
  const id = result.answerId;
  const cookie = `vs_student=${studentToken(student)}`;
  const put = (body: BodyInit, headers: Record<string, string> = {}, answerId = id) =>
    uploadRoute(new Request(`${ORIGIN}/x`, { method: "PUT", body, headers: { cookie, origin: ORIGIN, ...headers }, duplex: "half" } as RequestInit), {
      params: Promise.resolve({ id: answerId }),
    });
  const row = () => getDb().select().from(answers).where(eq(answers.id, id)).get()!;
  return { teacher, check, student, who, id, data, put, row, now, status: () => questionList(student.id)[0]!.status };
}
const listen = (id: string, teacher?: Teacher) =>
  audioRoute(new Request(`${ORIGIN}/x`, { headers: teacher ? { cookie: `vs_teacher=${createSession(teacher.id).token}` } : {} }), { params: Promise.resolve({ answerId: id }) });

describe("upload", () => {
  it("saves the exact bytes for each of the three file types", async () => {
    for (const mime of ["audio/webm", "audio/mp4", "audio/ogg"] as const) {
      const { teacher, data, put, row, status, id } = await setUp({ mime });
      expect(status()).toBe("committed");
      expect((await put(new Uint8Array(data))).status).toBe(200);
      expect(status()).toBe("saved");
      expect(fs.readFileSync(path.join(audioDir(), row().fileName!)).equals(data)).toBe(true);
      const heard = await listen(id, teacher);
      expect(heard.status).toBe(200);
      expect(Object.fromEntries(heard.headers)).toEqual({
        "cache-control": "private, no-store",
        "content-length": String(data.length),
        "content-type": mime,
        "x-content-type-options": "nosniff",
      });
      expect(Buffer.from(await heard.arrayBuffer()).equals(data)).toBe(true);
    }
  });

  it("stops reading a file that is larger than allowed", async () => {
    const { who, id, row } = await setUp();
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 100_000;
        controller.enqueue(new Uint8Array(sound("audio/webm", 100_000)));
      },
    });
    expect(await saveUpload(who(), id, endless)).toMatchObject({ status: 413 });
    expect(sent).toBeLessThan(60 * 24_000 + 262_144 + 400_000);
    expect(files()).toEqual([]);
    expect(row().fileName).toBeNull();
  });

  it("refuses another file, a cut off file and a file that is not audio, and leaves nothing behind", async () => {
    const one = await setUp();
    expect((await one.put(new Uint8Array(Buffer.concat([one.data.subarray(0, 4999), Buffer.from([1])])))).status).toBe(422);
    expect((await one.put(new Uint8Array(one.data.subarray(0, 4000)))).status).toBe(422);
    const page = Buffer.from("<!doctype html><script>alert(1)</script>".padEnd(500));
    const two = await setUp({ data: page });
    const refused = await two.put(new Uint8Array(page));
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({ code: "wrong_type" });
    const broken = new ReadableStream<Uint8Array>({ start: (c) => (c.enqueue(new Uint8Array(one.data.subarray(0, 100))), c.error(new Error("lost"))) });
    expect(await saveUpload(one.who(), one.id, broken)).toMatchObject({ status: 503 });
    expect(files()).toEqual([]);
    // It can still arrive in one piece afterwards.
    expect((await one.put(new Uint8Array(one.data))).status).toBe(200);
  });

  it("takes the same upload twice, also at the same moment, and keeps one file", async () => {
    const { put, data, row } = await setUp();
    const both = await Promise.all([put(new Uint8Array(data)), put(new Uint8Array(data))]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect((await put(new Uint8Array(data))).status).toBe(200);
    expect(files()).toEqual([row().fileName]);
  });

  it("is only for the student who recorded it, from our own page", async () => {
    const { put, data, id } = await setUp();
    const other = await setUp();
    expect((await put(new Uint8Array(data), { origin: "https://other.example" })).status).toBe(403);
    expect((await put(new Uint8Array(data), { cookie: "" })).status).toBe(401);
    expect((await other.put(new Uint8Array(data), {}, id)).status).toBe(404);
  });

  it("ends 24 hours after the answer was fixed", async () => {
    const { who, id, data, now } = await setUp();
    expect(await saveUpload(who(), id, inPieces(data), () => now + 1000 + DAY + 1)).toMatchObject({ status: 409, code: "too_late" });
    expect(await saveUpload(who(), id, inPieces(data), () => now + 1000 + DAY)).toEqual({ ok: true });
  });

  it("stops when the disk space for recordings is used up", async () => {
    const { put, data } = await setUp();
    process.env.MAX_STORAGE_MB = "0.001";
    expect((await put(new Uint8Array(data))).status).toBe(507);
    process.env.MAX_STORAGE_MB = "1";
    expect((await put(new Uint8Array(data))).status).toBe(200);
  });

  it("keeps nothing when the student stops while the file is on its way", async () => {
    const { who, id, data, student } = await setUp();
    const result = await saveUpload(who(), id, inPieces(data, () => stopAndDelete(freshStudent(student.id))));
    expect(result).toMatchObject({ status: 410 });
    expect(files()).toEqual([]);
  });
});

describe("who can listen", () => {
  it("only the teacher who owns the check, and only until the deletion date", async () => {
    const { teacher, id, data, put, student } = await setUp();
    const stranger = await setUp();
    expect((await listen(id, teacher)).status).toBe(404);
    await put(new Uint8Array(data));
    expect((await listen(id)).status).toBe(401);
    expect((await listen(id, stranger.teacher)).status).toBe(404);
    expect((await listen("nothing", teacher)).status).toBe(404);
    expect((await listen("../../vivaslip.db", teacher)).status).toBe(404);
    expect((await listen(id, teacher)).status).toBe(200);
    getDb().update(participants).set({ deleteContentAt: Date.now() - 1 }).where(eq(participants.id, student.id)).run();
    expect((await listen(id, teacher)).status).toBe(410);
    expect((await listen(id, stranger.teacher)).status).toBe(404);
  });
});
