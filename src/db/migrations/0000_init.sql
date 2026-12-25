CREATE TABLE `answers` (
	`id` text PRIMARY KEY NOT NULL,
	`question_id` text NOT NULL,
	`kind` text NOT NULL,
	`typed_text` text,
	`file_name` text,
	`mime` text,
	`bytes` integer,
	`sha256` text,
	`duration_ms` integer,
	`ended_reason` text,
	`committed_at` integer,
	`late_seconds` integer DEFAULT 0 NOT NULL,
	`uploaded_at` integer,
	FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `answers_question_id_unique` ON `answers` (`question_id`);--> statement-breakpoint
CREATE TABLE `checks` (
	`id` text PRIMARY KEY NOT NULL,
	`teacher_id` text NOT NULL,
	`code` text NOT NULL,
	`title` text NOT NULL,
	`prompt_text` text DEFAULT '' NOT NULL,
	`label_kind` text DEFAULT 'name' NOT NULL,
	`contact` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`entry` text DEFAULT 'link' NOT NULL,
	`question_count` integer DEFAULT 3 NOT NULL,
	`think_seconds` integer DEFAULT 30 NOT NULL,
	`answer_seconds` integer DEFAULT 60 NOT NULL,
	`question_mode` text DEFAULT 'auto' NOT NULL,
	`allow_typed_for_all` integer DEFAULT false NOT NULL,
	`templates_json` text NOT NULL,
	`templates_previewed_hash` text,
	`rubric_json` text NOT NULL,
	`closes_at` integer NOT NULL,
	`retention_days` integer DEFAULT 30 NOT NULL,
	`permission_confirmed_at` integer,
	`feedback_released_at` integer,
	`is_demo` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`teacher_id`) REFERENCES `teachers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `checks_code_unique` ON `checks` (`code`);--> statement-breakpoint
CREATE INDEX `checks_teacher` ON `checks` (`teacher_id`);--> statement-breakpoint
CREATE TABLE `deletion_log` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer NOT NULL,
	`reason` text NOT NULL,
	`files` integer NOT NULL,
	`participants` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `draws` (
	`id` text PRIMARY KEY NOT NULL,
	`check_id` text NOT NULL,
	`seed_hex` text NOT NULL,
	`percent` integer NOT NULL,
	`list_sha256` text NOT NULL,
	`listed` integer NOT NULL,
	`drawn` integer NOT NULL,
	`result_json` text NOT NULL,
	`method_version` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`check_id`) REFERENCES `checks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `draws_check` ON `draws` (`check_id`);--> statement-breakpoint
CREATE TABLE `participants` (
	`id` text PRIMARY KEY NOT NULL,
	`check_id` text NOT NULL,
	`label` text NOT NULL,
	`label_key` text NOT NULL,
	`token_version` integer DEFAULT 1 NOT NULL,
	`status` text DEFAULT 'invited' NOT NULL,
	`answer_mode` text DEFAULT 'audio' NOT NULL,
	`time_factor` real DEFAULT 1 NOT NULL,
	`other_way_requested_at` integer,
	`notice_version` text,
	`agreed_at` integer,
	`delete_content_at` integer,
	`content_deleted_at` integer,
	`submitted_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`check_id`) REFERENCES `checks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `participants_label` ON `participants` (`check_id`,`label_key`);--> statement-breakpoint
CREATE INDEX `participants_delete` ON `participants` (`delete_content_at`);--> statement-breakpoint
CREATE TABLE `questions` (
	`id` text PRIMARY KEY NOT NULL,
	`participant_id` text NOT NULL,
	`position` integer NOT NULL,
	`role` text NOT NULL,
	`template_id` text NOT NULL,
	`type` text NOT NULL,
	`text` text NOT NULL,
	`passage_start` integer,
	`passage_end` integer,
	`edited` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`shown_at` integer,
	`record_started_at` integer,
	`deadline_at` integer,
	FOREIGN KEY (`participant_id`) REFERENCES `participants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `questions_participant` ON `questions` (`participant_id`,`position`);--> statement-breakpoint
CREATE UNIQUE INDEX `questions_one_open` ON `questions` (`participant_id`) WHERE status in ('shown','recording');--> statement-breakpoint
CREATE TABLE `reviews` (
	`participant_id` text PRIMARY KEY NOT NULL,
	`comment` text DEFAULT '' NOT NULL,
	`talk_in_person` integer DEFAULT false NOT NULL,
	`active_seconds` integer DEFAULT 0 NOT NULL,
	`reviewed_at` integer,
	FOREIGN KEY (`participant_id`) REFERENCES `participants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `scores` (
	`question_id` text PRIMARY KEY NOT NULL,
	`score` integer NOT NULL,
	FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "score_range" CHECK("scores"."score" between 1 and 4)
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`teacher_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`teacher_id`) REFERENCES `teachers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sessions_teacher` ON `sessions` (`teacher_id`);--> statement-breakpoint
CREATE TABLE `submissions` (
	`participant_id` text PRIMARY KEY NOT NULL,
	`text` text NOT NULL,
	`word_count` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`participant_id`) REFERENCES `participants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `teachers` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`password_hash` text NOT NULL,
	`shortcuts_on` integer DEFAULT true NOT NULL,
	`playback_rate` real DEFAULT 1.5 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `teachers_email_unique` ON `teachers` (`email`);