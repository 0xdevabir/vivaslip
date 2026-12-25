# VivaSlip: product requirements

**In one sentence:** a teacher shares one link, each student answers a few spoken questions about their own written work, and the teacher listens and marks when it suits them.

## Users

| User | Situation | Needs |
|---|---|---|
| Teacher (account) | College or university, 30-150 students, sets written work | To hear whether each student can explain their own work, without 150 meetings |
| Student (no account) | Has finished the work, uses a phone or laptop | Clear rules, a fair try, a way to take part without recording, control over their recording |
| School reviewer (reads only) | Decides whether teachers may use the tool | Plain facts about data, access and deletion |

First market is higher education. The app is not for children under 13.

## Core workflow

Teacher creates a check -> student agrees to the notice and pastes their work -> server picks sentences and builds questions -> student sees one question with their own passage, gets thinking time, records one answer -> teacher listens beside the highlighted passage and marks 1-4.

## Rules that always hold

1. **No detector, no verdict.** VivaSlip never says or implies that a student cheated or used AI, and never calculates pass, fail, risk, an average or a recommendation. Only a teacher enters marks. A missing, late or typed answer is stated as a fact, in neutral words, and never lowers a mark.
2. **No behaviour tracking.** No webcam, tab-switch reports, voice analysis, voice matching or transcripts.
3. **No AI in version 1.** Questions come from written rules. Student work is not sent to any other service.
4. **Recordings are private.** No public file address. Every request for audio is checked.
5. **Deletion is real.** On the deletion date the files are removed from disk, not hidden.
6. **Nobody is forced to record.** The other route is on the same screen as the agreement, and no reason is asked for.

## User stories and acceptance criteria

### A. Teacher account
- **A1** Sign up, log in and log out with email and password.
  - Password 10-128 characters. The same message for a wrong email and a wrong password.
  - After 10 failed logins for one email in 15 minutes, further tries are refused with 429 until the window passes.
- **A2** Teacher A gets 404 for every page, action, CSV and audio file belonging to teacher B.

### B. Create a check
- **B1** Set title, assignment text (optional), number of questions 1-6 (default 3), thinking time 0-120 s (default 30), answer time 30-180 s (default 60), close date (default 14 days ahead, at most 120), days to keep recordings after closing 7-180 (default 30).
  - The form shows the marking estimate `questions x answer time / 1.5 + 15 s x questions`. Defaults show "about 2 min 45 s a student". Above 3 minutes it suggests fewer or shorter questions but does not block.
- **B2** Edit question templates, switch them on or off, add new ones, paste a sample text and see the exact questions it produces.
- **B3** Choose how questions reach students: **Straight away** (default) or **After I approve them**. A check cannot open until the teacher has viewed one preview made with the current templates.
- **B4** Before opening, the teacher confirms two statements: "I have checked that my school lets me record students with this tool" and "No student in this check is under 13, and I have followed my school's rules for any student under 18". The time is saved.
- **B5** Copy one link and an 8-character code. Close early, or move the close date.

### C. Student entry
- **C1** Opening the link shows title, teacher name, number of questions, times, and the notice (text below). Nothing is saved before the student agrees.
- **C2** Student enters a name **or** ID, whichever the teacher asked for. No email, birth date or photo.
- **C3** Student pastes text or opens a `.docx` or `.txt` file. The file is read in the browser; only its text is sent. 120-10,000 words, at most 60,000 characters. Student sees the extracted text and can correct it before sending.
- **C4** After sending, the student gets a private link to return with and is told to save it. The teacher can show it again or replace it.
- **C5** Until the last answer is sent, the student can choose "Stop and delete what I sent". It removes text, answers and audio at once.

### D. Microphone and practice
- **D1** A level meter shows sound, the student records up to 10 s and hears it back. A practice question follows and is never uploaded.
- **D2** Every microphone problem in PLAN section 6.2 shows its own plain message, a retry button and the "I can't record" route. No timer runs before the test has passed.

### E. Timed answer
- **E1** The question text is not in any response before the student presses "Show question".
- **E2** One take. The server keeps the times. An answer inside the limit is on time. One up to 10 minutes past it is accepted and marked "arrived N s after the time limit". Later than that it is refused, and the teacher can give another question.
- **E3** Losing the connection after recording does not lose the answer: the recording stays in the browser, retries by itself, and is still offered after a page reload.
- **E4** The student sees "Saved" only after the server has the complete file and its checksum matches.
- **E5** The same upload sent twice creates one answer.

### F. Another way to answer
- **F1** "I can't record" sends a request with no reason asked. The student sees that the teacher has been asked, not a dead end.
- **F2** Teacher can give one student: typed answers, extra time (1.25x, 1.5x, 2x), or an in-person talk. For in-person, the teacher sees the questions and marks them on the same screen.
- **F3** Teacher can allow typed answers for everybody when creating the check.

### G. Question approval and replacement
- **G1** With approval on, the student sees "Your teacher is checking your questions" and returns by private link. The teacher can approve one student or all.
- **G2** For a question not yet shown, the teacher can change the wording, choose a different sentence, swap in a reserve question or write their own.
- **G3** For a missed or failed answer, "Give another question" adds one. The first stays visible in the history.

### H. Review desk
- **H1** A whole student can be marked with the keyboard only: play, score each question, save, next.
- **H2** Audio for the current student is loaded before play, and the next student's audio is loaded ahead.
- **H3** The passage is highlighted in the full text and scrolled into view for each question.
- **H4** Speed 1x-2x, default 1.5x, remembered. Score 1-4, optional comment, "Talk in person" mark.
- **H5** The page shows the teacher's own median marking time after 5 students.
- **H6** Everything also works with a mouse, touch and a screen reader. Single-key shortcuts can be turned off.

### I. Class list and random draw
- **I1** Paste up to 300 names or IDs, one per line. Duplicates and blanks are reported by line. Each gets a private link, downloadable as CSV.
- **I2** Invite everyone or draw N%. The draw stores its seed, time, percentage, method and result, and can be checked by re-running it. Another draw is possible only before any student has started, and earlier draws stay in the record.

### J. Results
- **J1** Overview: invited, started, finished, marked, and answers per score. No average, ranking or risk list.
- **J2** CSV export: label, status, score per question, "talk in person", comment, neutral notes. Cells that could run as spreadsheet formulas are made safe.
- **J3** Teacher releases feedback; the student then sees marks and comments at the private link. Before release, the student sees only "received".

### K. Privacy and deletion
- **K1** On the deletion date the audio, submitted text, passages, question wording and typed answers are deleted. Names, scores and comments stay until the teacher deletes the check, or 365 days after closing at most.
- **K2** Delete one student, one check or the whole account at once, files included.
- **K3** The deletion date a student agreed to can be brought forward, never pushed back.
- **K4** Audio requested after its deletion date is refused with 410, even if the clean-up job has not run yet.
- **K5** A public page, "For your school", states what is stored, who can reach it, when it is deleted and what the app does not do.

### L. Landing and demo
- **L1** A visitor can paste a paragraph on the landing page and see questions made from it, in the browser, with nothing sent.
- **L2** An empty dashboard offers "Load a demo class". Everything in it is labelled Demo. Demo audio is generated tones and is described as such.

## Student notice (use this text)

> **Before you start**
>
> Your teacher, **{teacher}**, asks you to answer **{n} questions** about your own work. For each one you get **{think} seconds** to think and **{answer} seconds** to speak. You answer once.
>
> **What is saved:** the {name or ID} you type, the text you send, and a recording of your voice.
>
> **Who can hear it:** your teacher, through their account. The people who run this VivaSlip server also have technical access to stored files.
>
> **How long:** recordings and text are deleted on **{date}**. Marks and comments can stay for up to a year after the check closes.
>
> **What it is not used for:** VivaSlip does not detect cheating or AI, does not identify you by your voice, does not mark you automatically, and does not send your work to an AI service.
>
> **You have a choice:** if you can't record, or would rather not, choose "I need another way". You don't have to say why. You can stop and delete everything you sent at any time before your last answer. After that, ask your teacher.
>
> Questions about your data: **{contact}**.
>
> [ ] I have read this and I agree to be recorded for this check.
>
> **[Continue]**  **[I need another way]**

For a typed check, replace "a recording of your voice" with "the answers you type", and the tick-box text with "I have read this and I agree to take part". Save the notice version and the time of agreement.

## Privacy basis (checked 2026-12-25; not legal advice)

| Point | Source | Effect on the product |
|---|---|---|
| Under FERPA a "record" is information recorded in any way, including audio tape. Education records are those directly related to a student and kept by the school or someone acting for it. | [34 CFR 99.3](https://www.law.cornell.edu/cfr/text/34/99.3) | Treat recordings, text and marks as education records |
| A school may treat an outside party as a "school official" if it does a job staff would do, is under the school's direct control for the records, and only uses the data for that purpose. The school also needs reasonable methods to limit access. | [34 CFR 99.31(a)(1)](https://www.law.cornell.edu/cfr/text/34/99.31), [US Dept of Education](https://studentprivacy.ed.gov/faq/who-school-official-under-ferpa) | A teacher alone may not be able to approve the tool. Ask them to check (B4) and give the school the facts (K5) |
| GDPR: collect only what is needed, keep it no longer than needed, protect it. | [Article 5](https://gdpr-info.eu/art-5-gdpr/) | C2, K1-K4 |
| GDPR: consent is doubtful where there is a clear imbalance, especially with a public authority. | [Recital 43](https://gdpr-info.eu/recitals/no-43/) | The tick box records notice and agreement. The app must not claim it settles the school's legal basis |
| GDPR: someone handling data for a school needs a contract, acts on its instructions, and deletes or returns data at the end. | [Article 28(3)](https://gdpr-info.eu/art-28-gdpr/) | The "For your school" page helps a school write that contract; it does not replace it |
| A US children's rule (COPPA) counts audio of a child's voice as personal information. | [FTC FAQ F.1](https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions) | Not for under-13s |

A search excerpt of UK ICO guidance says an ordinary voice recording is not biometric data unless it is processed to identify someone. The ICO page itself refused our request, so this is not quoted as checked. Rule 2 (no voice analysis) keeps the product clear of the question.

**Wording:** say "supports your school's own approval process". Never say "compliant", "certified", "approved" or "secure enough for FERPA/GDPR".

## Out of scope

AI or cheating detection; automatic marks; transcripts; AI-written questions; video, webcam or screen capture; learning-platform integration; email sending; payments (landing may show planned prices only if marked as planned, and the free self-hosted version is the real offer); several teachers sharing one check; PDF import; languages other than English for sentence rules (other languages get whole-work questions or teacher-written ones).

## Success measures the product can show itself

- Teacher's median marking time per student (target under 3 minutes).
- Share of generated questions the teacher edits or swaps (tests whether the rules are good enough).

Both are shown to that teacher only. No analytics service.
