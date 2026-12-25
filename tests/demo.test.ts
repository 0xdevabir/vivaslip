import fs from "node:fs";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { answers, checks, participants, submissions } from "@/db/schema";
import { audioDir } from "@/lib/audio-store";
import { addToList } from "@/lib/class-list";
import { DAY, checkState } from "@/lib/checks";
import { loadDemo, toneFile } from "@/lib/demo";
import { deleteCheck, purge } from "@/lib/retention";
import { medianMarking, reviewPayload, reviewQueue } from "@/lib/review";
import { listStudents, workProblem } from "@/lib/students";
import { audioFor } from "@/lib/upload";
import { statusWords } from "@/lib/words";
import { openTestCheck, withTempData } from "./helpers";

withTempData();

describe("the demo class", () => {
  it("has three recorded, one typed, one who asks for another way and one who has not started, all named demo", async () => {
    const now = Date.now();
    const { teacher } = await openTestCheck({}, now);
    const made = loadDemo(teacher, now);
    if ("error" in made) throw new Error(made.error);
    const check = getDb().select().from(checks).where(eq(checks.id, made.id)).get()!;
    expect(check).toMatchObject({ isDemo: true, permissionConfirmedAt: null });
    expect(checkState(check, now)).toBe("open");
    const students = listStudents(check.id);
    expect(students.every((s) => s.label.endsWith("(demo)"))).toBe(true);
    expect(students.map((s) => statusWords(s, false)).sort()).toEqual(["Asks for another way", "Finished", "Finished", "Finished", "Finished", "Not started"]);
    for (const { text } of getDb().select().from(submissions).all()) expect(workProblem(text)).toBeNull();

    const queue = reviewQueue(check.id, now);
    expect(queue).toHaveLength(4);
    const states = queue.flatMap(({ id }) => reviewPayload(teacher.id, id, now)!.questions.map((q) => q.answer?.state));
    expect(states).toEqual(Array(12).fill("ready"));
    const audio = getDb().select().from(answers).where(eq(answers.kind, "audio")).all();
    expect(audio).toHaveLength(9);
    for (const answer of audio) {
      const found = audioFor(teacher.id, answer.id, now);
      expect(found.ok && fs.statSync(found.path).size).toBe(answer.bytes);
    }
    // No real student can be put into it, and a second one is not made.
    expect(addToList(check, "Real Person")).toHaveProperty("error");
    expect(loadDemo(teacher, now)).toHaveProperty("error");
    expect(medianMarking(teacher.id)).toBeNull();

    expect(purge(now + 14 * DAY)).toMatchObject({ students: 4, files: 9 });
    expect(deleteCheck(check.id, now)).toBe(true);
    expect(getDb().select().from(participants).all()).toEqual([]);
  });

  it("deletes its files with the check, and leaves none when it can't be made", async () => {
    const { teacher } = await openTestCheck();
    const now = Date.now();
    const files = () => (fs.existsSync(audioDir()) ? fs.readdirSync(audioDir()) : []);
    process.env.MAX_STORAGE_MB = "1";
    expect(loadDemo(teacher, now)).toHaveProperty("error");
    delete process.env.MAX_STORAGE_MB;
    expect(files()).toEqual([]);
    const made = loadDemo(teacher, now);
    expect(files()).toHaveLength(9);
    expect("id" in made && deleteCheck(made.id, now)).toBe(true);
    expect(files()).toEqual([]);
  });

  it("makes a WAV file of the length it says", () => {
    const file = Buffer.from(toneFile(2));
    expect(file.length).toBe(44 + 16_000);
    expect([file.toString("latin1", 0, 4), file.toString("latin1", 8, 16), file.readUInt32LE(40), file.readUInt32LE(4)]).toEqual(["RIFF", "WAVEfmt ", 16_000, 16_036]);
    expect(new Set(file.subarray(44)).size).toBeGreaterThan(20);
  });
});
