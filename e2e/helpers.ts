import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import { HANDWASHING } from "../src/lib/demo-texts";

const data = path.join(process.env.VIVASLIP_E2E ?? "", "data");

/** The server makes the folder when the first recording arrives. */
export function audioFiles(): string[] {
  const folder = path.join(data, "audio");
  return fs.existsSync(folder) ? fs.readdirSync(folder).filter((name) => name !== "tmp") : [];
}

export function sql(text: string, ...values: unknown[]): void {
  const file = fs.readdirSync(data).find((name) => name.endsWith(".db"));
  const db = new Database(path.join(data, file ?? "missing"), { fileMustExist: true });
  db.prepare(text).run(...values);
  db.close();
}

export async function newTeacher(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 860 } })).newPage();
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("Test Teacher");
  await page.getByLabel(/Email/).fill(`t${Date.now()}@school.example`);
  await page.getByLabel(/Password/).fill("a long password");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/checks");
  return page;
}

/** A check with 2 questions, opened for students. Leaves the teacher on its page and returns the class link. */
export async function openCheck(page: Page): Promise<string> {
  await page.getByRole("link", { name: "Create a check" }).click();
  await page.getByLabel("Title").fill("History essay");
  await page.getByLabel("Questions", { exact: true }).fill("2");
  await page.getByLabel("Time to think").fill("5");
  await page.getByLabel("Time to answer").fill("30");
  await page.getByRole("button", { name: "Save and look" }).click();
  await page.getByRole("button", { name: /Use these questions/ }).click();
  await page.getByLabel(/I have checked/).check();
  await page.getByLabel(/under 13/).check();
  await page.getByRole("button", { name: "Open for students" }).click();
  await expect(page.getByText("Code for your students")).toBeVisible();
  return page.getByText(/\/c\/[A-Z0-9]{8}/).innerText();
}

/** The private link of Noor, who has not started yet, in a new demo class. */
export async function demoLink(browser: Browser): Promise<string> {
  const teacher = await newTeacher(browser);
  await teacher.addInitScript(() => {
    navigator.clipboard.writeText = async (text) => void (document.title = text);
  });
  await teacher.getByRole("button", { name: "Load a demo class" }).click();
  await teacher.getByRole("link", { name: "Noor (demo)" }).click();
  await teacher.waitForURL("**/students/*");
  await teacher.reload();
  await teacher.getByRole("button", { name: "Copy the private link" }).click();
  await expect(teacher).toHaveTitle(/\/s\//);
  return teacher.title();
}

/** Noor on a phone, at the page before question 1. */
export async function demoStudent(browser: Browser, viewport: { width: number; height: number }): Promise<Page> {
  const student = await (await browser.newContext({ viewport })).newPage();
  student.on("dialog", (dialog) => dialog.accept());
  await student.goto(await demoLink(browser));
  await student.getByLabel(/I have read/).check();
  await student.getByRole("button", { name: "Continue", exact: true }).click();
  await sendWork(student);
  return student;
}

/** Goes to a control with the Tab key only, then presses a key on it. */
export async function key(page: Page, target: Locator, press: string): Promise<void> {
  await expect(target).toBeVisible();
  await expect(target).toBeEnabled();
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((element) => element === document.activeElement)) return page.keyboard.press(press);
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${target}`);
}

const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });

/** A student on a phone who uses the keyboard only, from the class link to "Question 1". */
export async function newStudent(browser: Browser, link: string, name: string): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 375, height: 780 } })).newPage();
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto(link);
  await key(page, page.getByLabel("Your name"), "End");
  await page.keyboard.type(name);
  await key(page, page.getByLabel(/I have read/), "Space");
  await key(page, button(page, "Continue"), "Enter");
  await page.waitForURL("**/s");
  await sendWork(page);
  await expect(page.getByRole("heading", { name: "Question 1 of 2" })).toBeVisible();
  return page;
}

/** From the empty work form to the page before question 1, with the keyboard only. */
export async function sendWork(page: Page): Promise<void> {
  // Not End: in an empty box it starts a page scroll that would still run when the work is sent.
  await key(page, page.locator("textarea"), "Shift");
  await page.keyboard.insertText(HANDWASHING);
  await key(page, button(page, "Send my work"), "Enter");
  // The button was far down the page. The next step still opens at its heading.
  await expect(page.getByRole("heading", { name: "Your questions are ready" })).toBeInViewport({ ratio: 1 });
  await key(page, button(page, "Test my microphone"), "Enter");
  await key(page, button(page, "Record a test"), "Enter");
  await page.waitForTimeout(1800);
  await key(page, button(page, "Stop"), "Enter");
  await key(page, button(page, "Yes, go on"), "Enter");
  await key(page, button(page, "Skip the practice"), "Enter");
}

export async function record(page: Page, number: number): Promise<void> {
  await key(page, button(page, new RegExp(`^Show question ${number}`)), "Enter");
  await expect(page.getByText("Time to think", { exact: true })).toBeInViewport({ ratio: 1 });
  await key(page, button(page, "Start answering now"), "Enter");
  await expect(page.getByText("Recording", { exact: true })).toBeVisible();
  await page.waitForTimeout(2500);
}

export const finish = (page: Page) => key(page, button(page, "I'm finished"), "Enter");
