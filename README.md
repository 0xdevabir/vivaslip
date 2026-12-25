# VivaSlip

Hear students explain their own work, without booking a meeting with each of them.

A teacher shares one link. Each student pastes their own text, gets a few questions about sentences in it, and answers out loud with a time limit. The teacher listens later, next to the sentence each question is about, and gives the marks.

VivaSlip is not a detector. It says nothing about who wrote a text and gives no result by itself: a person listens and decides.

## What it does

- **Questions from the student's own text.** Written rules pick sentences and turn them into questions. No AI and no outside service is used. The teacher can read and change the questions first.
- **Timed spoken answers** in the browser, on a phone or a laptop. Students need no account and no app. If the network drops, the answer waits on the device and is sent later.
- **Another way to answer.** Any student can ask for it. The teacher can choose typed answers, more time, or a talk in person.
- **A marking desk** for the keyboard: play, score from 1 to 4, comment, next student.
- **Class lists**, and a random draw that is written down so you can show how it was made.
- **Results** as a CSV file, and feedback that students see only when the teacher shares it.
- **Deletion with a date.** Texts, recordings and comments are deleted a number of days after the check closes. Students see that date before they start.

## Run it

You need Node 22 or newer and pnpm.

```sh
pnpm install
pnpm build
pnpm start
```

Open <http://localhost:3104>, create an account, and press **Load a demo class** to look around. The demo has six made-up students. Their recordings are tones, not voices. No login comes with the project.

For work on the code, use `pnpm dev`.

### Settings

Every setting is optional. Copy `.env.example` to `.env` to change one. It explains each value.

### Commands

| Command | What it does |
| --- | --- |
| `pnpm test` | Rules, access checks, timing, uploads, deletion |
| `pnpm test:e2e` | The whole flow in real browsers with a fake microphone, on port 3104. First run `pnpm exec playwright install chromium firefox` |
| `pnpm reset-password teacher@school.edu` | Prints a new password. VivaSlip sends no email, so this is the only way back in |
| `pnpm purge` | Deletes everything whose date has come. The server does the same when it starts and every hour |

## Before real students use it

- **Use https.** Browsers block the microphone on plain http. The only exception is localhost. Set `APP_URL` to the https address.
- **Run one server with a normal disk.** The database is one SQLite file and the recordings are files next to it, all in `DATA_DIR`. Several servers, or hosting that throws its disk away, will not work.
- **Decide about backups.** VivaSlip makes none. If you back up `DATA_DIR`, copy the database, the `audio` folder and the `secret` file. Deletion does not reach your backups, or files a teacher has downloaded, so give backups an end date too.
- **Set `ALLOW_SIGNUP=false`** once your teachers have accounts.
- **Ask your school.** Recordings of students are personal data. The page `/schools` lists what is stored and for how long. VivaSlip is not for children under 13. Nothing here is legal advice.

## Limits

- The rules that pick sentences are for **English** texts. They look at words, not at meaning, so some questions will miss. That is why a teacher can change them.
- The server controls when the question is shown and when the answer is fixed. It does not measure the true length of the audio; length comes from the browser. A student can still read from a second screen.
- **Tested in Chromium and Firefox** on a Mac, with a fake microphone. **Safari on Mac and iPhone is not tested**, and neither are real phones. Try it on your students' devices first.
- PDF files are not read. Students can paste text or choose a .docx or .txt file.

## How it is built

Next.js, SQLite through Drizzle, and files on disk. `src/lib` holds the rules, `src/lib/questions` the question maker, `src/app` the pages. `docs/PRD.md` says what was planned and why, `docs/PLAN.md` says how, and lists what changed on the way.
