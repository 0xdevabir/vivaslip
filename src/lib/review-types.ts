/** What the review desk gets for one student. Facts only: nothing here is computed into a judgement. */
export type ReviewAnswer = {
  id: string;
  kind: "audio" | "typed";
  /** waiting: still on the student's device. lost: it never arrived within a day. */
  state: "ready" | "waiting" | "lost" | "deleted";
  typedText: string | null;
  durationMs: number | null;
};
export type ReviewQuestion = {
  id: string;
  text: string;
  /** Place in the submitted text, or null for a question about the whole work. */
  start: number | null;
  end: number | null;
  /** Another question was given instead. Kept so that the history is complete. */
  replaced: boolean;
  notes: string[];
  answer: ReviewAnswer | null;
  score: number | null;
};
export type ReviewPayload = {
  id: string;
  label: string;
  text: string | null;
  notes: string[];
  inPerson: boolean;
  /** The date the student was told has passed: marks and the comment are all that is left. */
  deleted: boolean;
  questions: ReviewQuestion[];
  comment: string;
  talk: boolean;
  activeSeconds: number;
  reviewed: boolean;
};
