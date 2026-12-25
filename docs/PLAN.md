# VivaSlip: build plan

Read `PRD.md` first. Its "Rules that always hold" apply to every feature.

## 1. Stack

| Part | Choice | Note |
|---|---|---|
| App | Next.js 16 App Router, React 19, TypeScript strict, Tailwind 4 | `next lint` no longer exists in Next 16: run ESLint directly. Request `params` and `cookies()` are async |
| TypeScript | Pin `~6.0.3` | npm latest is 7.x, but `typescript-eslint` accepts only `<6.1.0` |
| Data | SQLite, `better-sqlite3`, Drizzle | One server with a disk. Not for serverless hosting, because audio lives on disk |
| Validation | Zod | Every server input |
| Passwords | `scrypt` from `node:crypto` | No dependency |
| Word files | `mammoth`, in the **browser** | The original file never reaches the server |
| Fonts | `@fontsource-variable/atkinson-hyperlegible-next`, `@fontsource-variable/literata` | Bundled, so builds work offline |
| Tests | Vitest; `@playwright/test` with a fake microphone | |

**pnpm 11 trap:** it stops with `ERR_PNPM_IGNORED_BUILDS` for packages with install scripts. Commit `pnpm-workspace.yaml` with `allowBuilds:` entries set to `true` or `false` for `better-sqlite3` and any other package it names (such as `sharp`, `esbuild`, `unrs-resolver`), and prove it with a clean clone.

**Scripts:** `dev` (`next dev -p 3104`), `build`, `start` (port 3104), `typecheck`, `lint`, `test`, `test:e2e`, `purge`, `reset-password`.

**First run:** `pnpm install && pnpm dev` must work with no `.env`. Migrations run when the database opens. Data goes in `./data` (ignored by git). If `APP_SECRET` is missing, create one in `data/secret` with mode 0600.

`.env.example`: `APP_URL=http://localhost:3104`, `DATA_DIR=./data`, `APP_SECRET=`, `ALLOW_SIGNUP=true`, `MAX_STORAGE_MB=5000`, `OPERATOR_CONTACT=`.

**AI:** none in version 1: no AI package, key or setting. Sending student work to another company would weaken the main privacy promise, and the rules work without it. If a later version adds suggestions, load the `claude-api` skill before writing that code, keep it off by default, make it a choice per check, and name the service in the student notice.

## 2. Layout

```
src/app/                      pages and route handlers
src/lib/questions/            pure generator: no database, runs in browser and server
src/lib/timing.ts             pure deadline rules
src/lib/draw.ts               pure random draw
src/lib/recorder/             format choice, state reducer, IndexedDB store, upload retry
src/lib/audio-store.ts        the only code that touches audio files
src/lib/access.ts             requireTeacher, ownCheck, ownAnswer, requireStudent
src/lib/retention.ts          deletion
src/db/                       schema, migrations, client
```

## 3. Data model

Ids are random (`crypto.randomBytes(16)`, base64url). Times are integers, ms since epoch, UTC. Foreign keys on, `ON DELETE CASCADE`. Open the database with WAL, `foreign_keys=ON`, `secure_delete=ON`.

**teachers**: id, email (unique, lower case), name, password_hash, shortcuts_on, playback_rate, created_at
**sessions**: token_hash (PK, SHA-256), teacher_id, expires_at (14 days)
**checks**: id, teacher_id, code (unique, 8 characters without look-alikes), title, prompt_text, label_kind `name|id`, contact, status `draft|open|closed`, entry `link|list`, question_count, think_seconds, answer_seconds, question_mode `auto|approve`, allow_typed_for_all, templates_json, templates_previewed_hash, rubric_json, closes_at, retention_days, permission_confirmed_at, feedback_released_at, is_demo, created_at
**participants**: id, check_id, label, label_key (normalised; unique with check_id), token_version, status `not_invited|invited|awaiting_approval|ready|in_progress|submitted|stopped`, answer_mode `audio|typed|in_person`, time_factor (1, 1.25, 1.5, 2), other_way_requested_at, notice_version, agreed_at, delete_content_at, content_deleted_at, submitted_at, created_at
**submissions**: participant_id (PK), text, word_count, created_at
**questions**: id, participant_id, position, role `main|reserve|replacement|replaced`, template_id, type, text (empty after deletion), passage_start, passage_end, edited, status `pending|shown|recording|committed|saved|missed`, shown_at, record_started_at, deadline_at
**answers**: id, question_id (unique), kind `audio|typed`, typed_text, file_name, mime, bytes, sha256, duration_ms, ended_reason `finished|time_up|mic_lost`, committed_at, late_seconds, uploaded_at
**reviews**: participant_id (PK), comment, talk_in_person, active_seconds, reviewed_at
**scores**: question_id (PK), score 1-4
**draws**: id, check_id, seed_hex, percent, list_sha256, listed, drawn, result_json (ids), method_version, created_at
**deletion_log**: id, at, reason `retention|student|check|account|stopped|records`, files, participants (counts only, no names)

Label uniqueness: trim, collapse spaces, NFC, lower case.

**Student access.** Token = `participantId + "." + base64url(HMAC-SHA256(APP_SECRET, "student:" + id + ":" + token_version))`. Compare in constant time. The teacher can show the link again, or replace it by raising `token_version`. `GET /s/[token]` is a route handler that sets a session cookie (`HttpOnly`, `SameSite=Lax`, `Secure` on https) and redirects to `/s`, so the token leaves the address bar.

## 4. Question generator (exact rules)

`generate(text, { count, seed, prompt?, templates? }) -> { main: Question[count], reserve: Question[3] }`

Pure and deterministic. `seed` in the app is the first 4 bytes of SHA-256(participantId) as an unsigned integer. These rules were run as a throwaway prototype, and the expected results in 4.7 are its real output. A 60,000-character text took about 25 ms.

### 4.1 Prepare the text
1. NFC; CRLF and CR to LF; tab and non-breaking spaces to a space; remove zero-width characters; trim line ends; three or more LF to two; trim. **Save this text.** All positions refer to it, so a passage is always `text.slice(start, end)`.
2. Stop at the first line that is only `References`, `Reference list`, `Bibliography`, `Works cited` or `Sources` (optional colon, any case), if it starts after half of the text.
3. Blocks: split on blank lines. If there are none, split on each LF, unless at least 3 lines have 8+ words and more than half of those lines have no end mark: then it is wrapped text and counts as one block.
4. Drop a block if it has 12 words or fewer and no end mark (a heading), or if letters are under 70% of its non-space characters.

A word is `/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu`.

### 4.2 Split into sentences
Split after `[.!?]+["'”’)\]]*` when followed by a space and then an optional opening quote or bracket plus a capital letter or digit. Do not split after a full stop if the word before it is a single letter or one of: `e.g i.e al dr mr mrs ms prof vs fig no pp p ch cf st eq ed eds vol approx u.s u.k`. Do not use `Intl.Segmenter`; its results can change with the runtime.

### 4.3 Which sentences may be used
Content words: lower case, `'s` removed, 5+ letters, not starting with a digit, not in the stop list (4.8), each once.

A sentence is used only if **all** are true:
- 10-45 words, ends in `.` or `!`, no web address
- at least 2 content words
- does not contain "this essay", "this paper", "this report", "this assignment" or "this section"
- at most 40% of its characters are inside double quotes
- its content words overlap every sentence of the teacher's assignment text by less than 0.6 (Jaccard: shared / all)

Second pass, only if there are not enough: 7-60 words and at most 80% quoted. All other rules stay.

### 4.4 Passage type
First match wins, in this order, ignoring case (`\|` in the table is a plain `|`):

| Type | Base | Pattern |
|---|---|---|
| method | 30 | `\b(?:i\|we)\s+(?:then\s+\|also\s+\|first\s+)?(?:used\|measured\|collected\|interviewed\|chose\|selected\|calculated\|tested\|compared\|surveyed\|recorded\|sampled\|coded\|built\|designed)\b` |
| definition | 22 | `\b(?:is\|are\|can be\|was)\s+(?:usually\s+\|often\s+)?defined as\b`, `\brefers? to\b`, `\b(?:is\|are)\s+known as\b`, `\bmeans that\b` |
| cause | 30 | `\b(?:because\|therefore\|consequently\|as a result\|due to\|leads? to\|led to\|causes?\|caused\|results? in\|resulted in)\b` |
| contrast | 26 | both sides must be in the sentence: `although`, `whereas`, `rather than`, `though` with words after it (not `as though`), `unlike`, `despite` or `in contrast to/with` (not `Despite this,`), `on the one hand` with `on the other`, or `however`, `nevertheless`, `in contrast` or `on the other hand` straight after a semicolon |
| evidence | 24 | `\baccording to\b`; `\b(?:studies\|data\|statistics\|researchers?\|census)\b`; `study`, `survey` or `experiment`, but not straight after a word that makes it a verb (`to`, `would`, `never`, `they`); a number followed by `%`, `percent` or `per cent`; an author-year citation such as `(Snow, 1855)` or `(Lee et al., 2020)` |
| judgement | 24 | `\b(?:should\|must\|ought to\|shows?\|showed\|suggests?\|demonstrates?\|proves?\|argues?\|clearly\|the best\|the worst\|the most\|more important\|failed\|succeeded\|justified\|unfair\|fair)\b` |
| general | 8 | anything else |

**Definition term** = the words before the matched phrase, without a leading "The / A / An / Here / In general" (and "term") or outer quotes. If it has 0 or more than 4 words, or starts with a pronoun, the sentence is not a definition: continue down the table. Lower-case the first letter unless the term is several capitalised words or an abbreviation.

### 4.5 Score and choose
Score = base
- +10 if 15-32 words, otherwise +4
- +3 for each content word used at least twice in the whole text (at most +12)
- +4 if it has a digit, or a capitalised word after a lower-case letter or comma
- -6 if it is in the first or last block and there are 4 or more blocks
- -10 if it starts with this, these, that, those, it, they, he, she or such
- -8 if 15% or more of it is quoted

Choose one at a time until there are `count + 3`. Before each choice, subtract from each candidate, for every sentence already chosen: **12** if same type, **10** if same block, **10** if same zone. Zones split the used text into `count` equal parts by start position. Highest wins; on a tie, the earlier sentence.

**No repeats:** skip a candidate that is already chosen, or whose content words overlap a chosen one by 0.5 or more.

The first `count` chosen are `main`, sorted by place in the text. The rest are `reserve`. Fill any gap with whole-work questions, which have no passage. The result always has exactly `count` main and 3 reserve questions, even for empty text.

### 4.6 Templates
The passage is shown above the question, so the question does not repeat it. For each type, start at index `seed % number of templates` and take the first one not yet used for this student; if all are used, reuse the starting one. Assign main questions first, then reserve.

| Id | Text |
|---|---|
| M1 | Why did you choose to do it this way, and what might have changed if you had done it another way? |
| M2 | Talk through this step. What did you actually do, and what could have gone wrong? |
| D1 | Explain “{term}” to someone who has never heard of it. Give an example that is not in your work. |
| D2 | What could someone mistake for “{term}” that is really something else, and what is the difference? |
| C1 | You say one thing leads to another here. Explain that link step by step. |
| C2 | Apart from the reason you give here, what else could explain this? |
| T1 | What two things are you setting against each other here, and which do you find stronger? |
| T2 | What would someone who disagrees with this say to you, and how would you answer? |
| E1 | Where does this evidence come from, and why did you trust it? |
| E2 | How does this evidence help your main point, and what does it not show? |
| J1 | What would change your mind about this? |
| J2 | What is the strongest reason for this claim, and where is it weakest? |
| G1 | Explain this in your own words. Try not to use {keys}. |
| G2 | Why does this belong in your work? What would be missing without it? |
| W1 | What is the main point of your work, and why did you choose it? |
| W2 | Which part was hardest to write or work out, and how did you get past it? |
| W3 | If you had one more week, what would you change first, and why? |
| W4 | Which source or idea shaped your thinking most, and how? |
| W5 | What is one thing you are still unsure about in this work? |
| W6 | How would you explain this work to a friend who does not study the subject? |

M method, D definition, C cause, T contrast, E evidence, J judgement, G general, W whole work.

`{keys}` = the two best content words of the sentence, written `“a” or “b”`. Word score = min(uses in the text, 5), times 1.2 if it has 8+ letters; on a tie, the earlier word.

**Teacher templates:** 10-300 characters. `{term}` is allowed only for definition, `{keys}` for any type with a passage. Any other `{...}` is an error. A type with no active template is skipped. At least 6 whole-work templates must stay active, so the main questions never repeat (a reserve question still can). Store the full set with the check. Show templates as text, never as HTML.

### 4.7 Test cases
Put the texts in the test files exactly as here.

**Text A** (the last lines are the reference list)
```
The Great Stink and the Making of a Modern Sewer

In the summer of 1858 the smell of the River Thames became so strong that Parliament could barely meet. This essay argues that the crisis changed how London paid for public health.

Before 1858 most London households emptied waste into cesspits or straight into the river. A cesspit is defined as a covered pit that stores household waste until it is emptied by hand. Many were never emptied, and the contents leaked into nearby wells.

Cholera spread quickly in crowded districts because drinking water was drawn from the same stretch of river that received the sewage. According to Snow (1855), houses supplied by one company had far more deaths than houses supplied by its rival. However, most doctors still believed that disease was carried by bad air rather than by water.

I compared the death figures for two districts in 1849 and 1866 to see whether the new sewers made a difference. The district connected to the sewers had far fewer deaths in 1866 than the district that was still waiting for a connection.

Parliament should have acted ten years earlier, when the evidence about drinking water was already public. The sewers succeeded for the wrong reason, since they were built to remove a smell and not to protect the water supply.

References

Snow, J. (1855) On the Mode of Communication of Cholera. London: John Churchill.
```

Candidates, `score type start-end` (block numbers start at 0 after dropping the heading):

| Score | Type | Block | Position | Starts with |
|---|---|---|---|---|
| 25 | general | 0 | 50-153 | In the summer of 1858 |
| 28 | general | 1 | 232-322 | Before 1858 most |
| 38 | definition, term `cesspit` | 1 | 323-417 | A cesspit is defined |
| 15 | general | 1 | 418-485 | Many were never |
| 52 | cause | 2 | 487-620 | Cholera spread quickly |
| 47 | evidence | 2 | 621-732 | According to Snow |
| 39 | contrast | 2 | 733-827 | However, most doctors |
| 50 | method | 3 | 829-941 | I compared the death |
| 31 | general | 3 | 942-1066 | The district connected |
| 40 | judgement | 4 | 1068-1174 | Parliament should have |
| 37 | judgement | 4 | 1175-1294 | The sewers succeeded |

"This essay argues..." and the reference list must not appear.

| Input | Main (template @ start) | Reserve |
|---|---|---|
| A, count 3, seed 0 | C1 @487, M1 @829, J1 @1068 | D1 @323, E1 @621, G1 @50 |
| A, count 3, seed 1 | C2 @487, M2 @829, J2 @1068 | D2 @323, E2 @621, G2 @50 |
| A, count 5, seed 0 | G1 @232, C1 @487, E1 @621, M1 @829, J1 @1068 | D1 @323, T1 @733, J2 @1175 |

In A/3/0, reserve D1 reads: `Explain “cesspit” to someone who has never heard of it. Give an example that is not in your work.` Reserve G1 reads: `Explain this in your own words. Try not to use “river” or “parliament”.`

**Text B** (simple writing, no cue words)
`My favourite place is the beach. It is sunny. We go there every year. The sand is warm and the water is cold. My brother likes to swim but I like to read. We eat chips on the wall. Then we go home.`
Count 3, seed 0 -> main G1 @110 (`... Try not to use “brother” or “likes”.`), W1, W2; reserve W3, W4, W5.

**Text C** (near-duplicate and copied assignment text)
`Photosynthesis refers to the process plants use to turn light into stored chemical energy. Plants grown under blue light grew taller because blue light is absorbed strongly by chlorophyll. Plants grown under blue light grew much taller because blue light is absorbed very strongly by chlorophyll. We measured the height of twelve bean plants every second day for four weeks. Explain how light colour affects the growth of bean plants in your experiment.`
- Count 4, seed 0, no assignment text -> D1 @0, C1 @91, M1 @297, E1 @375; reserve W1, W2, W3. The second "Plants grown" sentence is never used.
- Same with assignment text `Explain how light colour affects the growth of bean plants.` -> D1 @0, C1 @91, M1 @297, W1; reserve W2, W3, W4.

**Text P** (hard line breaks, no blank lines; keep the breaks)
```
Rivers in the north of the region flood more often because the
hills above them lost most of their tree cover in the last century. We measured
water levels at four bridges every week for three months and wrote them
down in a table. The council should plant new woodland before it
pays for higher walls, although walls protect houses sooner.
```
Count 3, seed 0 -> C1 0-130, M1 131-231, T1 232-340; reserve W1, W2, W3. Show passages with line breaks turned into spaces.

**Sentence splitting:** `Dr. Smith met J. K. Rowling at 9 a.m. in St. Ives. They talked, e.g. about books, for 2.5 hours! "Was it fun?" she asked. Yes.` -> 4 sentences: `Dr. ... Ives.`, `They ... hours!`, `"Was it fun?" she asked.`, `Yes.`

**Empty text**, count 2, seed 0 -> W1, W2; reserve W3, W4, W5.

**For every text above, seeds 0, 1 and 7, counts 1, 3 and 6:** exact lengths; no leftover `{` or `}`; no passage used twice; each passage equals `text.slice(start, end)`; the same input twice gives the same output.

### 4.8 Stop list
`about above after again against almost along already also although always among another because been before being below between both cannot could does doing down during each either else enough especially even ever every from further have having hence here however into itself just least less like made make makes many might more most much must need neither never nevertheless often only other others over perhaps quite rather really same should show showed shows since some something still such than that their theirs them themselves then there therefore these they thing things this those though through thus together toward towards under until upon used using very want were what when where whereas whether which while whose will with within without would your yours essay paper report example result results important significant different people`

If the prose rules and the expected results in 4.7 ever seem to disagree, 4.7 decides. Do not change an expected result to make a test pass; report it.

## 5. Timing (pure functions in `timing.ts`, `now` passed in)

`think` and `answer` are the check's times multiplied by the student's `time_factor`.

| Step | Rule |
|---|---|
| Show question | `POST show`: allowed only if it is the next pending question, none is open, the check is open and the student may start. One conditional `UPDATE ... WHERE status='pending'`. Sets `shown_at` and returns the text. A repeat returns the same question and times, not new ones |
| Start of answer | `POST record-start`: `record_started_at = min(now, shown_at + think + 10 s)`. If it never arrives, use `shown_at + think + 10 s` |
| Deadline | `record_started_at + answer + 15 s`. Typed: `shown_at + think + 2 x answer + 15 s` |
| Commit | `late_seconds = max(0, ceil((now - deadline) / 1000))`. 0-600 is accepted. Over 600: 409 `too_late`, status `missed` |
| Closing | A question shown before closing may still be finished. No new question after closing |

**Commit, then upload.** The moment recording stops, the browser sends a tiny commit: SHA-256, size, length, type, end reason. This is what the time limit applies to. The file itself may follow for up to 24 hours, and must match the committed size and SHA-256. A bad connection therefore costs the student nothing, and they cannot swap the recording afterwards. The commit is final: a second one with a different hash gets 409, one with the same hash gets 200.

Tests with think 30, answer 60, shown at 0 s:

| Case | Result |
|---|---|
| record-start at 30, commit at 100 | deadline 105, late 0 |
| record-start at 30, commit at 112 | late 7 |
| record-start at 30, commit at 705 / 706 | late 600, accepted / refused |
| record-start at 55 | counted from 40, deadline 115 |
| no record-start | deadline 115 |
| time factor 1.5, record-start at 45 | deadline 150 |
| typed | deadline 165 |

**Limits of this check, stated in the README:** the server controls when the question is shown and when the answer is fixed. It does not measure the true length of the audio; length comes from the browser. If the length is more than 5 s over the limit, show the teacher "Recording is N s longer than the limit". Refuse a length more than 30 s over.

**Reload or crash:** if a shown question is not committed and time remains, the student may continue with the remaining time. If not, it becomes `missed`. A missed question never blocks the next one.

## 6. Recording

### 6.1 Format
Take the first type for which `MediaRecorder.isTypeSupported` is true:
`audio/webm;codecs=opus`, `audio/mp4;codecs=mp4a.40.2`, `audio/mp4`, `audio/ogg;codecs=opus`, `audio/webm`, then the browser default. Never choose by browser name. After start, trust `recorder.mimeType`. Ask for `audioBitsPerSecond: 32000`, one channel, echo cancellation and noise suppression on; browsers may ignore these.

- Chrome and Firefox normally give WebM/Opus. Older Safari gives MP4; Safari 18.4 added WebM with Opus ([WebKit](https://webkit.org/blog/16574/webkit-features-in-safari-18-4/)).
- **Playback differs from recording.** Safari before about 17.5 cannot reliably play WebM/Opus ([caniuse](https://caniuse.com/opus)). Before playing, test `canPlayType`. If it is empty, say "This browser can't play this recording. Open VivaSlip in a current version of Chrome, Edge, Firefox or Safari." Do not convert files.
- MediaRecorder WebM files often report an infinite length. Show the saved `duration_ms`. In the review desk, load the file as a blob, set `currentTime` to a very large number once, wait for `timeupdate`, then return to 0 so that seeking works. Test this in Chrome.

### 6.2 Microphone problems
`getUserMedia` runs only from a button press. Keep the same stream for the whole session, in **one client page** (no navigation between questions).

| Signal | Message |
|---|---|
| `navigator.mediaDevices` missing, page not https | "Recording needs a secure (https) address. Ask your teacher for the correct link." |
| `MediaRecorder` missing, or no usable type | "This browser can't record. Try a current version of Chrome, Edge, Firefox or Safari." |
| `NotAllowedError`, `SecurityError` | "The microphone is blocked for this site. Allow it in the address bar settings, and check your device's privacy settings. Then try again." |
| `NotFoundError`, `OverconstrainedError` | "No microphone found. Plug one in or switch to a phone." |
| `NotReadableError`, `AbortError` | "Another app may be using the microphone. Close it and try again." |
| No reply in 15 s (the promise may never settle, [MDN](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)) | "Look for a box asking to use the microphone, and choose Allow." Keep waiting |
| Permission given, no sound in the test | "We can't hear anything. Check that the microphone is not muted." |

Every message has "Try again" and "I can't record".

During an answer: if the track ends, stop, commit what exists with `mic_lost`, and tell the student. If the file is empty, mark the question `missed` and tell the student the teacher can give another question. Request a screen wake lock where available. Do not log or report tab switching.

### 6.3 Recorder states
Pure reducer, unit tested:
`idle -> asking -> ready -> thinking -> recording -> stopping -> committing -> uploading -> saved`, plus `problem(kind)` and `missed`.
- The student may start before thinking time ends. At zero, recording starts by itself.
- At the limit, recording stops by itself. The student may finish early.
- Start only from a click, never from an effect: React Strict Mode runs effects twice in development.
- Time left is computed from `performance.now()` against server times, not by counting ticks.

### 6.4 Upload and recovery
1. Put the blob in IndexedDB (`answerId`, blob, hash) **before** the commit request.
2. Commit. Retry until it is answered; show "You're offline. Your answer is stored on this device."
3. `PUT /api/student/answers/[id]/audio`, raw body. Retry after 2, 5, 15, 30, then every 60 s, and on the `online` event.
4. Delete the local copy only after 200. The student can go on to the next question during an upload.
5. The last screen says "2 of 3 saved" until all are. Opening the private link again on the same device continues. Warn before leaving while an upload is waiting.
6. If IndexedDB is not available (private window), keep the blob in memory and say "Keep this page open".

### 6.5 Upload checks on the server
In this order: student cookie, question belongs to the student, answer committed and within 24 h, not deleted, room left under `MAX_STORAGE_MB`.
- Size cap = `min(12 MiB, answer seconds x 24,000 + 262,144)`. Check it at commit, and again **while reading the stream**. Do not use `arrayBuffer()`, `formData()` or a server action. Do not run `proxy.ts` on this route.
- Hash while streaming to `data/audio/tmp/<random>`; then compare size and hash, check the first bytes (WebM `1A 45 DF A3`, MP4 `ftyp` at byte 4, Ogg `OggS`), `fsync`, rename to `data/audio/<random>.bin`, then update the row. Remove the temp file on any error.
- Already saved with the same hash: 200. Wrong hash or type: 422. Too big: 413. Disk full: 507, and the browser keeps its copy.

### 6.6 Audio access
`GET /api/audio/[answerId]`: teacher session, then answer -> question -> participant -> check -> `teacher_id`. Not signed in 401; missing or not theirs 404; past `delete_content_at` or deleted 410. Headers: `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, content type from the three allowed values (demo may also use `audio/wav`). File names never come from the request and never appear in a response. Nothing is written under `public/`.

## 7. Routes

| Path | Purpose |
|---|---|
| `/` | Landing with live question maker |
| `/schools` | "For your school" data sheet |
| `/signup`, `/login`, `/settings` | Account, password change, shortcuts on/off, delete account |
| `/checks`, `/checks/new` | List, create |
| `/checks/[id]` | Overview, link, students, release, close, delete |
| `/checks/[id]/edit` | Settings, templates, preview |
| `/checks/[id]/list` | Class list, draw, link CSV |
| `/checks/[id]/students/[pid]` | Questions, another way, new link, delete |
| `/checks/[id]/review` | Review desk |
| `/checks/[id]/export.csv` | CSV (route handler) |
| `/c/[code]` | Notice and entry |
| `/s/[token]` -> `/s` | Student's private page: test, questions, status, feedback |
| `POST /api/student/questions/[id]/show`, `/record-start`, `/commit`; `PUT .../draft` | Timed answer |
| `PUT /api/student/answers/[id]/audio`, `GET /api/audio/[answerId]` | Files |

Use server actions for ordinary forms and route handlers for the student timer and files. Every state-changing route handler checks that `Origin` matches `APP_URL`. All student responses leave out reserve questions and the wording of questions not yet shown.

**Headers for all pages:** `Permissions-Policy: microphone=(self), camera=(), geolocation=()`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, a Content-Security-Policy with `media-src 'self' blob:` and `connect-src 'self'`; `X-Robots-Tag: noindex` for everything except `/` and `/schools`.

**Limits in memory:** login 10 per email per 15 min; new students 300 per check per hour (a whole class can share one school address, so do not limit by IP alone); at most 300 students per check. Never log names, text, tokens or IP addresses.

## 8. Review desk

**Layout, desktop.** Left 55%: the student's text in Literata, active passage highlighted and scrolled to one third of the height. Right 45%: question, player, four score buttons, then the other questions as compact rows. Top bar: label, "12 of 34", speed, neutral notes. Bottom bar: key hints. **Phone:** question and passage first, player and scores fixed at the bottom, full text behind a button.

**Queue:** finished, unmarked students, oldest first. No other order may suggest suspicion.

| Key | Action |
|---|---|
| `Space` | Play / pause |
| `J` / `L` | Back / forward 5 s |
| `[` / `]` | Slower / faster, 0.25 steps, 1x-2x |
| `1` `2` `3` `4` | Score this question, go to the next one and play it |
| `Up` / `Down` | Previous / next question |
| `T` | Talk in person, on/off |
| `C` | Write a comment; `Esc` leaves the box |
| `Enter` | Save and open the next student |
| `S` | Skip for now |
| `Z` | Undo the last score |
| `?` | Show keys |

- Keys do nothing in a text field, with Ctrl/Alt/Cmd held, or when switched off in settings. `Space` and `Enter` keep their normal effect on a focused button.
- Scores save at once and update the screen before the reply; on failure, show it and keep the value for retry. `Enter` saves the review, also if some questions have no score; say how many.
- Load audio as blobs: all of this student, then all of the next one. Release object URLs when moving on.
- Play the first answer after the first key or click (browsers block earlier playback).
- Score names, editable per check: 1 Could not explain, 2 Explained in part, 3 Explained, 4 Explained and went further. No total, average or colour that means pass or fail.
- `active_seconds` counts only while the page is visible and there was input or playback in the last 30 s. Show the teacher's median after 5 students.

Why it fits in 3 minutes: 3 answers x 60 s at 1.5x = 120 s, plus 15 s a question for reading and scoring = 165 s. This is arithmetic, not a measured result; never advertise it as measured.

## 9. Random draw

`count = max(1, ceil(n x percent / 100))`. Seed: 16 random bytes. For each student: `HMAC-SHA256(key = seed bytes, message = normalised label)` as hex; sort ascending; take the first `count`.

Test: seed `00112233445566778899aabbccddeeff`, labels `Student 01` to `Student 10`. Order: 09, 08, 07, 10, 06, 05, 04, 01, 03, 02. So 30% gives 09, 08, 07 and 25% also gives three. The key for `Student 09` starts `01b39a05b3e9`.

The check page explains the draw in one sentence and lets the teacher copy the record. Each draw is stored and never edited. Refuse a new draw (409) once any student has started. Student wording: "chosen at random", nothing more.

## 10. Deletion

- `delete_content_at = closes_at + retention_days`, copied to the student when they agree. Later changes may lower it, never raise it.
- **Content purge** at that time: remove audio files, submission, question text and passage positions, typed text. Set `content_deleted_at`. Keep label, scores, comment.
- **Record purge** 365 days after closing: remove the check and everything in it.
- Order: delete the file, then clear the row; a file already missing counts as deleted. If deleting fails, keep the row, log the answer id and try again next time.
- Runs at server start and hourly (`instrumentation.ts`, one timer per process), and by `pnpm purge`. Then `wal_checkpoint(TRUNCATE)`, so old text does not stay in the WAL file.
- Also remove files with no row, and temp files, when older than 1 hour. Abandoned entries (agreed but never finished) follow the same dates.
- README and `/schools` state plainly: this does not reach backups made by the person running the server, or files a teacher exported.
- Tests use a real temp folder and database: file gone, text gone, scores kept, audio 410 before and after the job, other students untouched, second run changes nothing.

## 11. Design direction

**Idea: the exam blue book.** Calm, official, kind to a nervous student. Not a surveillance tool: no red alerts, scores of trust, padlock art or eye icons.

| Token | Value | Use |
|---|---|---|
| Page | `#F2F5F8` | Background |
| Sheet | `#FFFFFF` | Writing surfaces |
| Ink | `#14202E` | Text |
| Blue book | `#1D4C7A` | Header band, main buttons, links |
| Rule | `#B9C8D6` | Ruled lines, borders |
| Highlighter | `#FFE561` | The active passage only |
| Recording | `#C2261C` | Only while the microphone is recording |

- **Type:** Atkinson Hyperlegible Next for the interface, because it was drawn for easy reading; Literata for student writing. Question at 22-28 px. Numbers in timers use tabular figures.
- **Signature:** when a question is revealed, the highlighter sweeps once across the student's own sentence (300 ms; no movement with reduced motion). The same mark appears on the landing page and in the review desk.
- **Layout:** a blue cover band with a white label holding the check title, like a blue book cover. Below, one ruled sheet. Square corners, thin rules, no floating cards or gradients.
- **Timer:** a line across the top of the sheet that shortens, with the seconds in text. Announce at 30, 10 and 0 s to screen readers. No ticking and no flashing.
- **Tone:** short, plain, second person. "Take a breath. Your question appears when you press the button." Errors say what happened and what to do.
- **Words never used for a student:** cheat, suspicious, flag, detect, authentic, integrity score, AI-written. Exception: the sentence saying that VivaSlip is not a detector.
- Contrast at least 4.5:1, focus always visible, targets at least 44 px on phones, works from 320 px. Status is always in words, not colour alone. Light theme only.

**Landing:** headline "Hear them explain it."; the live question maker directly below (paste a paragraph, or use Text A); how it works in three steps; what it does not do; link to `/schools`; "Create a check". No invented quotes, logos, user numbers or claims such as "saves 80%".

## 12. Feature checklist

Create the repo first (developer rules). One feature = one commit and one push. Each needs typecheck, lint, tests, and loading, empty and error states.

- [x] **F1 Base.** Next app on port 3104, tokens and fonts, database with first migration, headers, `/api/health`, `.env.example`, scripts. *Done when a clean clone runs with `pnpm install && pnpm dev`.*
- [x] **F2 Question generator.** Section 4 as a pure library. *Done when every case in 4.7 passes.*
- [x] **F3 Teacher accounts.** Sign up, log in, log out, settings, password change, `reset-password` script, access helpers. *Tests: hashing, session end, login limit, 404 across teachers.*
- [x] **F4 Create a check.** Settings, marking estimate, templates, live preview, permission statements, open and close, link and code. *Tests: template checks, cannot open without preview and statements, estimate 165 s for defaults.*
- [x] **F5 Student entry.** Notice, label, paste or `.docx`/`.txt` in the browser, saved text, questions made in the same transaction, private link, stop and delete. *Tests: nothing saved without agreement, word limits, double label, token check, closed check.*
- [x] **F6 Microphone test and recorder.** Sections 6.1-6.3 with a practice question; nothing uploaded. *Tests: format choice for faked Chrome, Firefox, old Safari and none; each error message; the reducer.*
- [x] **F7 Timed questions.** Section 5: show, record-start, commit, typed answers with draft saving every 5 s, server deadline. The last saved draft counts when time runs out. *Tests: timing table, two shows at once, second commit, wording absent before show.*
- [x] **F8 Upload and private playback.** Sections 6.4-6.6. *Tests: too big while streaming, wrong hash, wrong first bytes, repeat upload, another teacher 404, signed out 401, past date 410; reload with a waiting upload finishes.*
- [x] **F9 Review desk.** Section 8. *Tests: key map, keys off in text fields, score saving, queue order, median.*
- [x] **F10 Approve and change questions.** Approve one or all, edit, choose another sentence, swap, own question, give another question. *Tests: cannot change a shown question, replacement flow.*
- [x] **F11 Another way to answer.** Request without reason, typed, extra time, in person. *Tests: factors change times; in-person marking works without audio.*
- [x] **F12 Class list and draw.** Section 9 and link CSV. *Tests: the vector, refusal after a start, earlier draws kept.*
- [x] **F13 Results.** Overview, CSV, release, student feedback page. *Tests: formula-safe cells (`= + - @`, tab, CR), nothing visible before release.*
- [x] **F14 Deletion.** Section 10, delete student, check and account, `/schools` page. *Tests in section 10.*
- [x] **F15 Landing, demo class, README, whole-flow test.** Demo: 6 students, 3 finished with generated tone files (WAV made by code), 1 typed, 1 waiting for another way, 1 not started; every label and page says Demo. Playwright with fake microphone in Chromium and Firefox: create check, enter, record 2 answers, mark by keyboard, release, see feedback, delete, audio gone.

**Word check (from F1, part of `test`):** scan interface text in `src` for the words in section 11 and for "FERPA compliant", "GDPR compliant" and "certified". Allow only listed sentences.

**README must say:** what it does; how to run; https is needed for microphones except on localhost; one server with a disk; backups; no password email, use the script; sentence rules are for English; which browsers were really tested; not legal advice.

**If time is short,** cut in this order: draw (keep the list), choosing another sentence in F10, phone layout of the review desk. Never cut F8 access checks, F11 or F14.

## 13. Final proof

1. Clean clone, install, build, all tests.
2. Whole flow in Chromium and Firefox. **Safari on Mac and iPhone cannot be proven with the Playwright fake microphone: do it by hand or report it as not tested.**
3. Turn the network off after an answer, reload, turn it on: the answer arrives.
4. With `curl`: audio without a session, with another teacher's session, and after the deletion date.
5. Run the purge and list `data/audio` before and after.
6. Look at 320, 768 and 1280 px, and use the student flow and review desk with the keyboard only.

### Changes from plan

- The marking desk turns each recording into WAV in the browser before playing it. Files made by a browser carry no length and no index: Firefox could not jump in them, and a recording made in Firefox did not play at all with the first version.
- Space pressed while a recording is still loading is remembered, and it starts when it is ready.
- Up and down in the marking desk move between questions without starting the sound.
- Login is a route handler, so that too many tries can be answered with status 429.
- `/c` without a code is a page where a student types the code.
- Students can skip the practice question. The microphone test cannot be skipped.
- The class list is added after a check is opened, not while it is set up.
- The record of a draw keeps the ids of students, not their names, so it holds no names after deletion. The order that goes into the draw is made from the names in lower case.
- Shared feedback can be taken back. It also covers students who are marked later.
- A student whose work has been deleted leaves the marking queue.
- The demo class is a check with a class list, so no real student can enter it with a code.
- The repository is public.
- The contrast rule is stricter than in the prototype. A sentence that opens with "However," points back to the sentence before, so asking which two things it sets against each other made no sense. It now falls through to the later rules. The verbs in "never study a table" and "to survey" no longer count as evidence. The results in 4.7 are unchanged. The rules look at words, not meaning, so a question can still miss its sentence.

## 14. Open assumptions

- Rules make good enough questions. Tested on short samples only, not on real student work. The app shows the share of questions a teacher changed.
- Marking under 3 minutes is calculated, not measured.
- "Straight away" is the default so a student can finish in one visit; approval would make 150 students come back.
- 13-17-year-olds are allowed only under the school's own rules. Schools may still refuse.
- Teachers will accept that the time limit is not cheat-proof: a student can read from a second screen.
