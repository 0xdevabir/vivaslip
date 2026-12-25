import { PASSAGE_TYPES, type QuestionType } from "./classify";

export type Template = { id: string; type: QuestionType; text: string; on: boolean };

export const TYPE_ORDER: readonly QuestionType[] = [...PASSAGE_TYPES, "whole"];

export const TYPE_NAMES: Record<QuestionType, string> = {
  method: "What the student did",
  definition: "A definition",
  cause: "Cause and effect",
  contrast: "A contrast",
  evidence: "Evidence or a source",
  judgement: "A claim or judgement",
  general: "Any other sentence",
  whole: "The whole work",
};

const t = (id: string, type: QuestionType, text: string): Template => ({ id, type, text, on: true });

export const DEFAULT_TEMPLATES: readonly Template[] = [
  t("M1", "method", "Why did you choose to do it this way, and what might have changed if you had done it another way?"),
  t("M2", "method", "Talk through this step. What did you actually do, and what could have gone wrong?"),
  t("D1", "definition", "Explain “{term}” to someone who has never heard of it. Give an example that is not in your work."),
  t("D2", "definition", "What could someone mistake for “{term}” that is really something else, and what is the difference?"),
  t("C1", "cause", "You say one thing leads to another here. Explain that link step by step."),
  t("C2", "cause", "Apart from the reason you give here, what else could explain this?"),
  t("T1", "contrast", "What two things are you setting against each other here, and which do you find stronger?"),
  t("T2", "contrast", "What would someone who disagrees with this say to you, and how would you answer?"),
  t("E1", "evidence", "Where does this evidence come from, and why did you trust it?"),
  t("E2", "evidence", "How does this evidence help your main point, and what does it not show?"),
  t("J1", "judgement", "What would change your mind about this?"),
  t("J2", "judgement", "What is the strongest reason for this claim, and where is it weakest?"),
  t("G1", "general", "Explain this in your own words. Try not to use {keys}."),
  t("G2", "general", "Why does this belong in your work? What would be missing without it?"),
  t("W1", "whole", "What is the main point of your work, and why did you choose it?"),
  t("W2", "whole", "Which part was hardest to write or work out, and how did you get past it?"),
  t("W3", "whole", "If you had one more week, what would you change first, and why?"),
  t("W4", "whole", "Which source or idea shaped your thinking most, and how?"),
  t("W5", "whole", "What is one thing you are still unsure about in this work?"),
  t("W6", "whole", "How would you explain this work to a friend who does not study the subject?"),
];

export const MIN_WHOLE = 6;
export const MAX_TEMPLATES = 60;

/** Problems a teacher can fix, one message per template id. The key "all" is for the set. */
export function templateProblems(templates: readonly Template[]): Record<string, string> {
  const problems: Record<string, string> = {};
  if (templates.length > MAX_TEMPLATES) problems.all = `Keep at most ${MAX_TEMPLATES} questions.`;
  const seen = new Set<string>();
  for (const { id, type, text } of templates) {
    if (seen.has(id)) problems.all = "Two questions have the same id. Reload the page and try again.";
    seen.add(id);
    const length = text.trim().length;
    if (length < 10 || length > 300) {
      problems[id] = "Write between 10 and 300 characters.";
      continue;
    }
    const rest = text
      .replaceAll("{term}", type === "definition" ? "" : "{term}")
      .replaceAll("{keys}", type === "whole" ? "{keys}" : "");
    if (rest.includes("{term}")) problems[id] = "{term} only works in a question about a definition.";
    else if (rest.includes("{keys}")) problems[id] = "{keys} needs a sentence, so it can't be used for the whole work.";
    else if (/[{}]/.test(rest)) problems[id] = "Only {term} and {keys} can be written in curly brackets.";
  }
  if (templates.filter((item) => item.type === "whole" && item.on).length < MIN_WHOLE) {
    problems.all ??= `Keep at least ${MIN_WHOLE} questions about the whole work switched on. They fill in when a text has few usable sentences.`;
  }
  return problems;
}
