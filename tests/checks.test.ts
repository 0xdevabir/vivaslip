import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { checks, participants, type Check, type Teacher } from "@/db/schema";
import { createTeacher } from "@/lib/accounts";
import { DAY, closeCheck, createCheck, isOpen, newCheckInput, openCheck, readTemplates, saveTemplates, updateOpened } from "@/lib/checks";
import { DEFAULT_RUBRIC, estimateSeconds, minutesAndSeconds } from "@/lib/marking";
import { DEFAULT_TEMPLATES } from "@/lib/questions";
import { withTempData } from "./helpers";

const NOW = 1_800_000_000_000;
const values = {
  title: "Essay 2",
  promptText: "",
  labelKind: "name",
  entry: "link",
  questionCount: "3",
  thinkSeconds: "30",
  answerSeconds: "60",
  questionMode: "auto",
  allowTypedForAll: false,
  contact: "office@school.example",
  closesAt: NOW + 14 * DAY,
  retentionDays: "30",
  rubric: [...DEFAULT_RUBRIC],
};

describe("marking estimate", () => {
  it("is 165 s for the defaults", () => {
    expect(estimateSeconds(3, 60)).toBe(165);
    expect(minutesAndSeconds(165)).toBe("2 min 45 s");
    expect(minutesAndSeconds(120)).toBe("2 min");
  });
});

describe("check settings", () => {
  const wrong = (change: object) => {
    const result = newCheckInput(NOW).safeParse({ ...values, ...change });
    return result.success ? [] : result.error.issues.map((issue) => issue.path[0]);
  };
  it("keeps every number in its range", () => {
    expect(wrong({})).toEqual([]);
    expect(wrong({ questionCount: "7" })).toEqual(["questionCount"]);
    expect(wrong({ questionCount: undefined })).toEqual(["questionCount"]);
    expect(wrong({ thinkSeconds: "0" })).toEqual([]);
    expect(wrong({ thinkSeconds: "121" })).toEqual(["thinkSeconds"]);
    expect(wrong({ answerSeconds: "29" })).toEqual(["answerSeconds"]);
    expect(wrong({ retentionDays: "6" })).toEqual(["retentionDays"]);
    expect(wrong({ closesAt: NOW - 1 })).toEqual(["closesAt"]);
    expect(wrong({ closesAt: NOW + 122 * DAY })).toEqual(["closesAt"]);
    expect(wrong({ title: "  " })).toEqual(["title"]);
  });
});

describe("opening and closing", () => {
  withTempData();
  const both = { permission: true, age: true };
  const fresh = (id: string) => getDb().select().from(checks).where(eq(checks.id, id)).get() as Check;
  const setup = async (): Promise<{ teacher: Teacher; check: Check }> => {
    const teacher = (await createTeacher({ name: "Ada", email: "ada@school.example", password: "a long password" }, NOW))!;
    return { teacher, check: createCheck(teacher, newCheckInput(NOW).parse(values), NOW) };
  };

  it("can't open without a preview of the current questions and both statements", async () => {
    const { check } = await setup();
    expect(openCheck(check, both, NOW)).toBe("preview");
    expect(saveTemplates(check, readTemplates(check), true)).toEqual({});
    expect(openCheck(fresh(check.id), { ...both, permission: false }, NOW)).toBe("permission");
    expect(openCheck(fresh(check.id), { ...both, age: false }, NOW)).toBe("age");
    // Changing the questions without looking at them again takes the preview back.
    const changed = DEFAULT_TEMPLATES.map((item) => (item.id === "J1" ? { ...item, text: "What would make you think again?" } : item));
    saveTemplates(check, changed, false);
    expect(openCheck(fresh(check.id), both, NOW)).toBe("preview");
    saveTemplates(check, changed, true);
    expect(openCheck(fresh(check.id), both, NOW)).toBeNull();
    const open = fresh(check.id);
    expect(open.permissionConfirmedAt).toBe(NOW);
    expect(isOpen(open, NOW)).toBe(true);
    expect(saveTemplates(open, changed, true)).toHaveProperty("all");
  });

  it("refuses bad questions", async () => {
    const { check } = await setup();
    expect(saveTemplates(check, [], true)).toHaveProperty("all");
  });

  it("moves a deletion date closer, never further away", async () => {
    const { check } = await setup();
    saveTemplates(check, readTemplates(check), true);
    openCheck(fresh(check.id), both, NOW);
    const agreed = check.closesAt + 30 * DAY;
    getDb()
      .insert(participants)
      .values({ id: "p1", checkId: check.id, label: "Sam", labelKey: "sam", deleteContentAt: agreed, createdAt: NOW })
      .run();
    const date = () => getDb().select().from(participants).get()?.deleteContentAt;
    const edit = { ...newCheckInput(NOW).parse(values) };
    updateOpened(fresh(check.id), { ...edit, retentionDays: 90 }, NOW);
    expect(date()).toBe(agreed);
    updateOpened(fresh(check.id), { ...edit, retentionDays: 10 }, NOW);
    expect(date()).toBe(check.closesAt + 10 * DAY);
    closeCheck(fresh(check.id), NOW + DAY);
    expect(date()).toBe(NOW + 11 * DAY);
    expect(isOpen(fresh(check.id), NOW + DAY)).toBe(false);
    updateOpened(fresh(check.id), { ...edit, closesAt: NOW + 20 * DAY }, NOW + 2 * DAY);
    expect(isOpen(fresh(check.id), NOW + 3 * DAY)).toBe(true);
    expect(date()).toBe(NOW + 11 * DAY);
  });
});
