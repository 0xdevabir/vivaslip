import { describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { questionList, showQuestion } from "@/lib/answers";
import { deletionLog, participants, questions, submissions } from "@/db/schema";
import { DAY, closeCheck } from "@/lib/checks";
import { SAMPLE_TEXT } from "@/lib/questions/sample";
import { stopAndDelete } from "@/lib/retention";
import { studentFromToken, studentToken } from "@/lib/student-links";
import { GET as openLink } from "@/app/(student)/s/[token]/route";
import { agree, askForAnotherWay, enter, findCheckByCode, labelField, labelKey, noticeFacts, submitWork, workProblem } from "@/lib/students";
import { NOW, enterTestStudent, freshCheck, freshStudent, openTestCheck, questionsOf, readyStudent, withTempData } from "./helpers";

withTempData();
const everyone = () => getDb().select().from(participants).all();

describe("coming in", () => {
  it("saves nothing until the student agrees or asks for another way", async () => {
    const { check } = await openTestCheck();
    findCheckByCode(check.code);
    noticeFacts(check);
    expect(everyone()).toEqual([]);
    const student = enterTestStudent(check);
    expect(student.agreedAt).toBe(NOW);
    expect(student.noticeVersion).toBeTruthy();
    expect(student.deleteContentAt).toBe(check.closesAt + 30 * DAY);
  });

  it("saves only the label with 'I need another way', and takes no work without agreement", async () => {
    const { check } = await openTestCheck();
    const result = enter(check, "Ana", false, NOW);
    if (!result.ok) throw new Error();
    expect(result.participant).toMatchObject({ label: "Ana", agreedAt: null, noticeVersion: null, otherWayRequestedAt: NOW, answerMode: "audio" });
    expect(submitWork(check, result.participant, SAMPLE_TEXT, NOW)).toBeTruthy();
    expect(getDb().select().from(submissions).all()).toEqual([]);
    expect(agree(check, result.participant, NOW + 5)).toBe(true);
    expect(submitWork(check, freshStudent(result.participant.id), SAMPLE_TEXT, NOW)).toBeNull();
  });

  it("switches to typing at once where the teacher allows it for everybody", async () => {
    const { check } = await openTestCheck({ allowTypedForAll: true });
    const result = enter(check, "Ana", false, NOW);
    if (!result.ok) throw new Error();
    expect(result.participant).toMatchObject({ answerMode: "typed", otherWayRequestedAt: null });
    expect(noticeFacts(check, result.participant)).toMatchObject({ typed: true, answer: 120 });
    expect(askForAnotherWay(getDb(), check, result.participant, NOW)).toBe("asked");
  });

  it("refuses the same label twice, whatever the spaces and capitals", async () => {
    const { check } = await openTestCheck();
    enterTestStudent(check, "Sam Lee");
    expect(enter(check, "  sam   LEE ", true, NOW)).toEqual({ ok: false, reason: "taken" });
    expect(labelKey("Zoe\u0308")).toBe(labelKey("ZO\u00cb"));
    expect(labelField("name").safeParse("   ").success).toBe(false);
    const other = await openTestCheck();
    expect(enter(other.check, "Sam Lee", true, NOW).ok).toBe(true);
  });

  it("refuses closed checks, list checks and more than 300 students", async () => {
    const { check } = await openTestCheck();
    expect(enter(check, "Late", true, check.closesAt)).toEqual({ ok: false, reason: "closed" });
    const list = await openTestCheck({ entry: "list" });
    expect(enter(list.check, "Sam", true, NOW)).toEqual({ ok: false, reason: "list" });
    for (let i = 0; i < 300; i++) expect(enter(check, `S${i}`, true, NOW).ok).toBe(true);
    expect(enter(check, "One more", true, NOW)).toEqual({ ok: false, reason: "busy" });
    expect(enter(check, "One more", true, NOW + 2 * 60 * 60_000)).toEqual({ ok: false, reason: "full" });
  });

  it("finds a check by its code in any writing, but never a draft", async () => {
    const { check } = await openTestCheck();
    expect(findCheckByCode(` ${check.code.slice(0, 4).toLowerCase()}-${check.code.slice(4)} `)?.id).toBe(check.id);
    getDb().run(`update checks set status = 'draft'`);
    expect(findCheckByCode(check.code)).toBeNull();
  });
});

describe("sending work", () => {
  it("keeps the word limits", () => {
    const text = (n: number) => Array.from({ length: n }, () => "word").join(" ");
    expect(workProblem(text(119))).toContain("119 words");
    expect(workProblem(text(120))).toBeNull();
    expect(workProblem(text(10_000))).toBeNull();
    expect(workProblem(text(10_001))).toContain("10,001");
    expect(workProblem("a".repeat(60_001))).toContain("60,000");
  });

  it("saves the text and its questions together, once", async () => {
    const { check } = await openTestCheck();
    const student = readyStudent(check);
    expect(student.status).toBe("ready");
    const list = questionsOf(student.id);
    expect(list.map((q) => q.role)).toEqual(["main", "main", "main", "reserve", "reserve", "reserve"]);
    expect(list.every((q) => q.status === "pending" && q.text)).toBe(true);
    expect(submitWork(check, student, SAMPLE_TEXT, NOW)).toContain("already");
    expect(questionsOf(student.id)).toHaveLength(6);
  });

  it("waits for the teacher when questions need approval, and refuses after closing", async () => {
    const { check } = await openTestCheck({ questionMode: "approve" });
    expect(readyStudent(check).status).toBe("awaiting_approval");
    const late = enterTestStudent(check, "Late");
    closeCheck(check, NOW + 5);
    expect(submitWork(freshCheck(check.id), late, SAMPLE_TEXT, NOW + 6)).toContain("closed");
    expect(freshStudent(late.id).status).toBe("invited");
  });
});

describe("private link", () => {
  it("accepts only the exact, current token", async () => {
    const { check } = await openTestCheck();
    const student = enterTestStudent(check);
    const other = enterTestStudent(check, "Other");
    const token = studentToken(student);
    expect(studentFromToken(token)?.participant.id).toBe(student.id);
    const [id, sign] = token.split(".") as [string, string];
    for (const wrong of [undefined, "", id, `${id}.`, `${id}.${sign.slice(0, -1)}`, `${other.id}.${sign}`, `${token}.x`, `nobody.${sign}`])
      expect(studentFromToken(wrong)).toBeNull();
    getDb().run(`update participants set token_version = 2`);
    expect(studentFromToken(token)).toBeNull();
    expect(studentFromToken(studentToken({ id: student.id, tokenVersion: 2 }))?.participant.id).toBe(student.id);
  });

  it("sends a wrong link to a page that explains it", async () => {
    const response = await openLink(new Request("http://localhost:3104/s/x.y"), { params: Promise.resolve({ token: "x.y" }) });
    expect(response.headers.get("location")).toBe("/s?link=wrong");
    expect(response.headers.get("set-cookie")).toBeNull();
  });
});

describe("stop and delete", () => {
  it("removes text and questions at once and keeps only the label", async () => {
    const { check } = await openTestCheck();
    const student = readyStudent(check);
    const other = readyStudent(check, "Other");
    expect(stopAndDelete(student, NOW + 10)).toBe("stopped");
    expect(getDb().select().from(submissions).all().map((s) => s.participantId)).toEqual([other.id]);
    expect(getDb().select().from(questions).all().every((q) => q.participantId === other.id)).toBe(true);
    expect(freshStudent(student.id)).toMatchObject({ status: "stopped", contentDeletedAt: NOW + 10, label: "Sam Lee" });
    expect(getDb().select().from(deletionLog).all()).toMatchObject([{ reason: "stopped", files: 0, participants: 1 }]);
  });

  it("is refused after the last answer", async () => {
    const { check } = await openTestCheck();
    const student = readyStudent(check);
    getDb().run(`update participants set status = 'submitted'`);
    expect(stopAndDelete(student, NOW)).toBe("too_late");
    expect(questionsOf(student.id)).toHaveLength(6);
  });
});

describe("another way while a question is open", () => {
  it("does not change the kind of answer under the student", async () => {
    const { check } = await openTestCheck({ allowTypedForAll: true });
    const student = readyStudent(check);
    showQuestion({ check, participant: student }, questionList(student.id)[0]!.id, NOW);
    expect(askForAnotherWay(getDb(), check, student, NOW)).toBe("open");
    expect(freshStudent(student.id).answerMode).toBe("audio");
  });
});
