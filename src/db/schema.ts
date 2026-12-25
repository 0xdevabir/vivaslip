import { sql } from "drizzle-orm";
import { check, index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/** Times are milliseconds since 1970, UTC. Ids are random. */

export const teachers = sqliteTable("teachers", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  shortcutsOn: integer("shortcuts_on", { mode: "boolean" }).notNull().default(true),
  playbackRate: real("playback_rate").notNull().default(1.5),
  createdAt: integer("created_at").notNull(),
});

export const sessions = sqliteTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    teacherId: text("teacher_id")
      .notNull()
      .references(() => teachers.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at").notNull(),
  },
  (t) => [index("sessions_teacher").on(t.teacherId)],
);

export const checks = sqliteTable(
  "checks",
  {
    id: text("id").primaryKey(),
    teacherId: text("teacher_id")
      .notNull()
      .references(() => teachers.id, { onDelete: "cascade" }),
    code: text("code").notNull().unique(),
    title: text("title").notNull(),
    promptText: text("prompt_text").notNull().default(""),
    labelKind: text("label_kind", { enum: ["name", "id"] }).notNull().default("name"),
    contact: text("contact").notNull(),
    status: text("status", { enum: ["draft", "open", "closed"] }).notNull().default("draft"),
    entry: text("entry", { enum: ["link", "list"] }).notNull().default("link"),
    questionCount: integer("question_count").notNull().default(3),
    thinkSeconds: integer("think_seconds").notNull().default(30),
    answerSeconds: integer("answer_seconds").notNull().default(60),
    questionMode: text("question_mode", { enum: ["auto", "approve"] }).notNull().default("auto"),
    allowTypedForAll: integer("allow_typed_for_all", { mode: "boolean" }).notNull().default(false),
    templatesJson: text("templates_json").notNull(),
    templatesPreviewedHash: text("templates_previewed_hash"),
    rubricJson: text("rubric_json").notNull(),
    closesAt: integer("closes_at").notNull(),
    retentionDays: integer("retention_days").notNull().default(30),
    permissionConfirmedAt: integer("permission_confirmed_at"),
    feedbackReleasedAt: integer("feedback_released_at"),
    isDemo: integer("is_demo", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("checks_teacher").on(t.teacherId)],
);

export const participants = sqliteTable(
  "participants",
  {
    id: text("id").primaryKey(),
    checkId: text("check_id")
      .notNull()
      .references(() => checks.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    labelKey: text("label_key").notNull(),
    tokenVersion: integer("token_version").notNull().default(1),
    status: text("status", {
      enum: ["not_invited", "invited", "awaiting_approval", "ready", "in_progress", "submitted", "stopped"],
    })
      .notNull()
      .default("invited"),
    answerMode: text("answer_mode", { enum: ["audio", "typed", "in_person"] }).notNull().default("audio"),
    timeFactor: real("time_factor").notNull().default(1),
    otherWayRequestedAt: integer("other_way_requested_at"),
    noticeVersion: text("notice_version"),
    agreedAt: integer("agreed_at"),
    deleteContentAt: integer("delete_content_at"),
    contentDeletedAt: integer("content_deleted_at"),
    submittedAt: integer("submitted_at"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [
    uniqueIndex("participants_label").on(t.checkId, t.labelKey),
    index("participants_delete").on(t.deleteContentAt),
  ],
);

export const submissions = sqliteTable("submissions", {
  participantId: text("participant_id")
    .primaryKey()
    .references(() => participants.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  wordCount: integer("word_count").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const questions = sqliteTable(
  "questions",
  {
    id: text("id").primaryKey(),
    participantId: text("participant_id")
      .notNull()
      .references(() => participants.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    role: text("role", { enum: ["main", "reserve", "replacement", "replaced"] }).notNull(),
    templateId: text("template_id").notNull(),
    type: text("type").notNull(),
    text: text("text").notNull(),
    passageStart: integer("passage_start"),
    passageEnd: integer("passage_end"),
    edited: integer("edited", { mode: "boolean" }).notNull().default(false),
    status: text("status", { enum: ["pending", "shown", "recording", "committed", "saved", "missed"] })
      .notNull()
      .default("pending"),
    shownAt: integer("shown_at"),
    recordStartedAt: integer("record_started_at"),
    deadlineAt: integer("deadline_at"),
  },
  (t) => [
    index("questions_participant").on(t.participantId, t.position),
    // The database itself refuses a second open question for one student.
    uniqueIndex("questions_one_open").on(t.participantId).where(sql`status in ('shown','recording')`),
  ],
);

export const answers = sqliteTable("answers", {
  id: text("id").primaryKey(),
  questionId: text("question_id")
    .notNull()
    .unique()
    .references(() => questions.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["audio", "typed"] }).notNull(),
  typedText: text("typed_text"),
  fileName: text("file_name"),
  mime: text("mime"),
  bytes: integer("bytes"),
  sha256: text("sha256"),
  durationMs: integer("duration_ms"),
  endedReason: text("ended_reason", { enum: ["finished", "time_up", "mic_lost"] }),
  /** Empty while a typed answer is only a draft. */
  committedAt: integer("committed_at"),
  lateSeconds: integer("late_seconds").notNull().default(0),
  uploadedAt: integer("uploaded_at"),
});

export const reviews = sqliteTable("reviews", {
  participantId: text("participant_id")
    .primaryKey()
    .references(() => participants.id, { onDelete: "cascade" }),
  comment: text("comment").notNull().default(""),
  talkInPerson: integer("talk_in_person", { mode: "boolean" }).notNull().default(false),
  activeSeconds: integer("active_seconds").notNull().default(0),
  /** Empty until the teacher saves the student as marked. */
  reviewedAt: integer("reviewed_at"),
});

export const scores = sqliteTable(
  "scores",
  {
    questionId: text("question_id")
      .primaryKey()
      .references(() => questions.id, { onDelete: "cascade" }),
    score: integer("score").notNull(),
  },
  (t) => [check("score_range", sql`${t.score} between 1 and 4`)],
);

export const draws = sqliteTable(
  "draws",
  {
    id: text("id").primaryKey(),
    checkId: text("check_id")
      .notNull()
      .references(() => checks.id, { onDelete: "cascade" }),
    seedHex: text("seed_hex").notNull(),
    percent: integer("percent").notNull(),
    listSha256: text("list_sha256").notNull(),
    listed: integer("listed").notNull(),
    drawn: integer("drawn").notNull(),
    resultJson: text("result_json").notNull(),
    methodVersion: text("method_version").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("draws_check").on(t.checkId)],
);

/** Counts only. Never names, ids or text. */
export const deletionLog = sqliteTable("deletion_log", {
  id: text("id").primaryKey(),
  at: integer("at").notNull(),
  reason: text("reason", {
    enum: ["retention", "student", "check", "account", "stopped", "records"],
  }).notNull(),
  files: integer("files").notNull(),
  participants: integer("participants").notNull(),
});

export type Teacher = typeof teachers.$inferSelect;
export type Check = typeof checks.$inferSelect;
export type Participant = typeof participants.$inferSelect;
export type Question = typeof questions.$inferSelect;
export type Answer = typeof answers.$inferSelect;
export type Review = typeof reviews.$inferSelect;
export type Draw = typeof draws.$inferSelect;
