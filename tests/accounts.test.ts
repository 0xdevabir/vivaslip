import { describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { checks, sessions } from "@/db/schema";
import { findOwnCheck, readCookie, sameOrigin } from "@/lib/access";
import { SESSION_MS, changePassword, createSession, createTeacher, endSession, logIn, signupInput, teacherFromToken } from "@/lib/accounts";
import { hashPassword, verifyPassword } from "@/lib/passwords";
import { limits } from "@/lib/rate-limit";
import { withTempData } from "./helpers";

const ada = { name: "Ada", email: "ada@school.example", password: "correct horse battery" };

describe("teacher accounts", () => {
  withTempData();

  it("hashes with a new salt each time and never stores the password", async () => {
    const [one, two] = await Promise.all([hashPassword(ada.password), hashPassword(ada.password)]);
    expect(one).not.toBe(two);
    expect(one).not.toContain(ada.password);
    expect(await verifyPassword(ada.password, one)).toBe(true);
    expect(await verifyPassword("correct horse batterY", one)).toBe(false);
  });

  it("checks sign-up input", () => {
    expect(signupInput.safeParse({ ...ada, password: "short" }).success).toBe(false);
    expect(signupInput.safeParse({ ...ada, password: "x".repeat(129) }).success).toBe(false);
    expect(signupInput.parse({ ...ada, email: "  ADA@School.example " }).email).toBe(ada.email);
  });

  it("refuses a second account with the same email", async () => {
    expect(await createTeacher(ada)).not.toBeNull();
    expect(await createTeacher(ada)).toBeNull();
  });

  it("gives the same answer for a wrong email and a wrong password", async () => {
    await createTeacher(ada);
    expect(await logIn("ada@school.example", "wrong password")).toEqual({ ok: false, reason: "wrong" });
    expect(await logIn("nobody@school.example", "wrong password")).toEqual({ ok: false, reason: "wrong" });
    expect((await logIn(" Ada@School.example", ada.password)).ok).toBe(true);
  });

  it("stops after 10 failed logins until the window passes", async () => {
    const mail = { ...ada, email: "limit@school.example" };
    await createTeacher(mail);
    const start = 1_000_000;
    for (let i = 0; i < 10; i++) expect(limits.login.take(mail.email, start + i)).toBe(true);
    expect(await logIn(mail.email, mail.password, start + 100)).toEqual({ ok: false, reason: "too_many" });
    expect((await logIn(mail.email, mail.password, start + 15 * 60_000 + 100)).ok).toBe(true);
  });

  it("ends a session on log out and after 14 days", async () => {
    const teacher = (await createTeacher(ada))!;
    const now = Date.now();
    const { token } = createSession(teacher.id, now);
    expect(getDb().select().from(sessions).get()?.tokenHash).not.toBe(token);
    expect(teacherFromToken(token, now)?.id).toBe(teacher.id);
    expect(teacherFromToken(token, now + SESSION_MS)).toBeNull();
    endSession(token);
    expect(teacherFromToken(token, now)).toBeNull();
    expect(teacherFromToken("made-up")).toBeNull();
  });

  it("changing the password logs out other devices only", async () => {
    const teacher = (await createTeacher(ada))!;
    const here = createSession(teacher.id).token;
    const there = createSession(teacher.id).token;
    expect(await changePassword(teacher, "not the password", "another long one", here)).toBe(false);
    expect(await changePassword(teacher, ada.password, "another long one", here)).toBe(true);
    expect(teacherFromToken(here)).not.toBeNull();
    expect(teacherFromToken(there)).toBeNull();
  });

  it("hides another teacher's check", async () => {
    const a = (await createTeacher(ada))!;
    const b = (await createTeacher({ ...ada, email: "bob@school.example" }))!;
    getDb()
      .insert(checks)
      .values({ id: "c1", teacherId: a.id, code: "ACDEFGHJ", title: "Essay", contact: "x", templatesJson: "[]", rubricJson: "[]", closesAt: 1, createdAt: 1 })
      .run();
    expect(findOwnCheck(a.id, "c1")?.title).toBe("Essay");
    expect(findOwnCheck(b.id, "c1")).toBeNull();
  });

  it("reads cookies and checks the origin", () => {
    const make = (headers: Record<string, string>) => new Request("http://localhost:3104/x", { headers });
    expect(readCookie(make({ cookie: "a=1; vs_teacher=abc" }), "vs_teacher")).toBe("abc");
    expect(sameOrigin(make({ origin: "http://localhost:3104" }))).toBe(true);
    expect(sameOrigin(make({ origin: "http://evil.example" }))).toBe(false);
    expect(sameOrigin(make({}))).toBe(false);
  });
});
