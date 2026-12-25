import { expect, test } from "@playwright/test";
import { audioFiles, finish, newStudent, newTeacher, openCheck, record, sql } from "./helpers";

test("from a new check to deleted recordings", async ({ browser }) => {
  const before = audioFiles().length;
  const teacher = await newTeacher(browser);
  const student = await newStudent(browser, await openCheck(teacher), "Ada Example");
  const checkUrl = teacher.url();

  await record(student, 1);
  await finish(student);
  await record(student, 2);
  await finish(student);
  await expect(student.getByRole("heading", { name: "You are finished" })).toBeVisible();
  await expect(student.getByText("2 of 2 answers saved")).toBeVisible();
  expect(audioFiles()).toHaveLength(before + 2);

  // Marking, with the keyboard only once the desk is open.
  await teacher.reload();
  const audioRequest = teacher.waitForRequest("**/api/audio/*");
  await teacher.getByRole("link", { name: /^Mark/ }).click();
  const audioUrl = (await audioRequest).url();
  await expect(teacher.getByRole("heading", { name: "Ada Example" })).toBeVisible();
  await teacher.keyboard.press("Space");
  await expect(teacher.getByRole("button", { name: "Pause" })).toBeVisible();
  // To the end, then back to the start of a recording that is shorter than 5 seconds.
  await expect(teacher.getByRole("button", { name: "Play" })).toBeVisible();
  const place = teacher.getByLabel("Place in the recording");
  expect(Number(await place.inputValue())).toBeGreaterThan(2);
  await teacher.keyboard.press("j");
  await expect(place).toHaveValue("0");
  await teacher.keyboard.press("3");
  await expect(teacher.getByText("Question 2", { exact: true })).toBeVisible();
  await teacher.keyboard.press("4");
  await teacher.keyboard.press("c");
  await teacher.keyboard.type("You explained the lime well.");
  await teacher.keyboard.press("Escape");
  await teacher.keyboard.press("Enter");
  await expect(teacher.getByRole("link", { name: "Back to the check" })).toBeVisible();

  // The student sees feedback only after the teacher shares it.
  await student.reload();
  await expect(student.getByRole("heading", { name: "You are finished" })).toBeVisible();
  await expect(student.getByText("You explained the lime well.")).toHaveCount(0);
  await teacher.goto(checkUrl);
  await teacher.getByRole("button", { name: "Share feedback with students" }).click();
  await expect(teacher.getByText("Feedback is shared.")).toBeVisible();
  await student.reload();
  await expect(student.getByText("You explained the lime well.")).toBeVisible();

  // Who can fetch the recording.
  const nobody = await browser.newContext();
  const other = await newTeacher(browser);
  expect((await teacher.request.get(audioUrl)).status()).toBe(200);
  expect((await nobody.request.get(audioUrl)).status()).toBe(401);
  expect((await student.request.get(audioUrl)).status()).toBe(401);
  expect((await other.request.get(audioUrl)).status()).toBe(404);

  await teacher.getByRole("link", { name: "Ada Example" }).click();
  await teacher.waitForURL("**/students/*");
  const id = teacher.url().split("/").at(-1);
  sql("update participants set delete_content_at = ? where id = ?", Date.now() - 1000, id);
  expect((await teacher.request.get(audioUrl)).status()).toBe(410);
  sql("update participants set delete_content_at = ? where id = ?", Date.now() + 86_400_000, id);
  expect((await teacher.request.get(audioUrl)).status()).toBe(200);

  await teacher.getByRole("button", { name: "Delete this student" }).click();
  await teacher.waitForURL(checkUrl);
  expect(audioFiles()).toHaveLength(before);
  expect((await teacher.request.get(audioUrl)).status()).toBe(404);
  await student.reload();
  await expect(student.getByText("You explained the lime well.")).toHaveCount(0);
});

test("an answer given without a network arrives after a reload", async ({ browser }) => {
  const before = audioFiles().length;
  const teacher = await newTeacher(browser);
  const student = await newStudent(browser, await openCheck(teacher), "Ben Example");
  await record(student, 1);
  await student.context().setOffline(true);
  await finish(student);
  await expect(student.getByText("stored on this device, and we keep")).toBeVisible();
  await student.reload().catch(() => undefined);
  expect(audioFiles()).toHaveLength(before);
  await student.context().setOffline(false);
  // Firefox loads the page again by itself once the network is back, which can stop the first attempt.
  await expect(() => student.goto("/s")).toPass();
  await expect(student.getByText("1 of 1 answer saved")).toBeVisible({ timeout: 40_000 });
  expect(audioFiles()).toHaveLength(before + 1);
});
