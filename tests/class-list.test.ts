import { describe, expect, it } from "vitest";
import { GET as linksRoute } from "@/app/(teacher)/checks/[id]/links.csv/route";
import type { Check } from "@/db/schema";
import { createSession } from "@/lib/accounts";
import { addToList, canDraw, drawOutcome, drawRecord, invite, listDraws, makeDraw, percentField, readList } from "@/lib/class-list";
import { csvResponse, toCsv } from "@/lib/csv";
import { drawCount, drawKey, drawOrder } from "@/lib/draw";
import { studentFromToken } from "@/lib/student-links";
import { agree, enter, labelKey, listStudents } from "@/lib/students";
import { NOW, freshStudent, openTestCheck, withTempData } from "./helpers";

withTempData();
const SEED = "00112233445566778899aabbccddeeff";
const TEN = Array.from({ length: 10 }, (_, i) => `Student ${String(i + 1).padStart(2, "0")}`);
const chosen = (check: Check) => listStudents(check.id).filter((s) => s.status === "invited").map((s) => s.label);

describe("the draw", () => {
  it("gives the planned order, keys and counts", () => {
    const order = drawOrder(SEED, TEN.map((label) => ({ labelKey: labelKey(label) }))).map((item) => item.labelKey.slice(-2));
    expect(order).toEqual(["09", "08", "07", "10", "06", "05", "04", "01", "03", "02"]);
    expect(drawKey(SEED, labelKey("Student 09")).slice(0, 12)).toBe("01b39a05b3e9");
    expect([drawCount(10, 30), drawCount(10, 25), drawCount(10, 1), drawCount(3, 100), drawCount(300, 33)]).toEqual([3, 3, 1, 3, 99]);
  });
  it("chooses the first ones, whatever the order of the list", async () => {
    const { check } = await openTestCheck({ entry: "list" });
    addToList(check, [...TEN].reverse().join("\n"), NOW);
    expect(makeDraw(check, 30, NOW, SEED).ok).toBe(true);
    expect(chosen(check)).toEqual(["Student 07", "Student 08", "Student 09"]);
    const [draw] = listDraws(check.id);
    expect(draw).toMatchObject({ seedHex: SEED, percent: 30, listed: 10, drawn: 3, methodVersion: "1", createdAt: NOW });
    const record = drawRecord(check, draw!, listStudents(check.id));
    expect(record).toContain(`Seed: ${SEED}`);
    expect(record).toMatch(/1\. Student 09 {2}01b39a05b3e9[0-9a-f]{52} {2}chosen/);
    expect(record.match(/ {2}chosen$/gm)).toHaveLength(3);
    // The stored result holds no names.
    expect(draw!.resultJson).not.toMatch(/student/i);
  });
  it("can be done again before anyone starts, keeps earlier draws, and is refused after a start", async () => {
    const { check } = await openTestCheck({ entry: "list" });
    addToList(check, TEN.join("\n"), NOW);
    expect(makeDraw(check, 50, NOW).ok).toBe(true);
    const first = listDraws(check.id)[0]!;
    expect(makeDraw(check, 30, NOW + 1000, SEED).ok).toBe(true);
    expect(chosen(check)).toHaveLength(3);
    expect(listDraws(check.id)).toHaveLength(2);
    expect(listDraws(check.id)[1]).toEqual(first);

    const student = listStudents(check.id).find((s) => s.label === "Student 09")!;
    expect(agree(check, student, NOW + 2000)).toBe(true);
    expect(canDraw(check.id)).toBe(false);
    expect(makeDraw(check, 100, NOW + 3000)).toMatchObject({ ok: false, status: 409 });
    expect(listDraws(check.id)).toHaveLength(2);
    expect(chosen(check)).toHaveLength(3);
    // One more can still be chosen by hand. The student isn't told that this was a draw.
    const extra = listStudents(check.id).find((s) => s.label === "Student 02")!;
    expect(invite(check, extra.id)).toBe(1);
    expect(drawOutcome(check.id, extra.id)).toBe("not_chosen");
    expect(drawOutcome(check.id, student.id)).toBe("chosen");
  });
  it("needs a list and a sensible share", async () => {
    const { check } = await openTestCheck({ entry: "list" });
    expect(makeDraw(check, 30, NOW)).toMatchObject({ ok: false, status: 400 });
    for (const bad of ["0", "101", "12.5", "x", undefined]) expect(percentField.safeParse(bad).success).toBe(false);
    expect(percentField.parse("30")).toBe(30);
  });
});

describe("the list", () => {
  it("reports empty, repeated and known lines by number", () => {
    const { labels, problems } = readList("Ana\r\n\r\n ana \nBo  Li\nCem\n" + "x".repeat(81) + "\n\n\n", "name", new Set(["cem"]));
    expect(labels).toEqual(["Ana", "Bo Li"]);
    expect(problems.map((p) => [p.line, p.why])).toEqual([
      [2, "Empty line"],
      [3, "The same as line 1"],
      [5, "Already on the list"],
      [6, "Use at most 80 characters."],
    ]);
  });
  it("has room for 300, adds nothing when there are more, and never doubles a student", async () => {
    const { check } = await openTestCheck({ entry: "list" });
    const many = (n: number) => Array.from({ length: n }, (_, i) => `S${i}`).join("\n");
    expect(addToList(check, many(301), NOW)).toHaveProperty("error");
    expect(listStudents(check.id)).toHaveLength(0);
    expect(addToList(check, many(300), NOW)).toEqual({ added: 300, problems: [] });
    expect(addToList(check, "S1\nNew", NOW)).toHaveProperty("error");
    expect(addToList(check, "S1", NOW)).toMatchObject({ added: 0, problems: [{ line: 1 }] });
    expect(addToList(check, "  \n ", NOW)).toHaveProperty("error");
    expect(invite(check)).toBe(300);
  });
  it("belongs to checks with private links only", async () => {
    const { check } = await openTestCheck();
    expect(addToList(check, "Ana", NOW)).toHaveProperty("error");
    const list = await openTestCheck({ entry: "list" });
    expect(enter(list.check, "Ana", true, NOW)).toEqual({ ok: false, reason: "list" });
  });
});

describe("CSV", () => {
  it("quotes, and keeps cells from running as formulas", () => {
    expect(toCsv([["a", 'say "hi"', "x,y", "two\nlines", 3]])).toBe('a,"say ""hi""","x,y","two\nlines",3\r\n');
    for (const risky of ["=1+1", "+1", "-1", "@SUM(A1)", "\t=1", "\r=1"]) expect(toCsv([[risky]])).toBe(`"'${risky}"\r\n`);
    const headers = csvResponse('Eßay "2"\r\nX: y', []).headers;
    expect(headers.get("Content-Disposition")).toBe('attachment; filename="e-ay-2-x-y.csv"');
  });
  it("gives working links for chosen students, only to the owner", async () => {
    const { teacher, check } = await openTestCheck({ entry: "list" });
    addToList(check, "Ana\nBo", NOW);
    const ana = listStudents(check.id)[0]!;
    invite(check, ana.id);
    const get = (teacherId?: string) =>
      linksRoute(new Request("http://localhost/x", { headers: teacherId ? { cookie: `vs_teacher=${createSession(teacherId).token}` } : {} }), {
        params: Promise.resolve({ id: check.id }),
      });
    const response = await get(teacher.id);
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toMatch(/Name,Private link\r\nAna,http/);
    expect(body).not.toContain("Bo");
    expect(studentFromToken(body.trim().split("/s/")[1])?.participant.id).toBe(ana.id);
    expect((await get()).status).toBe(404);
    expect((await get((await openTestCheck()).teacher.id)).status).toBe(404);
    expect(freshStudent(ana.id).agreedAt).toBeNull();
  });
});
