import { countWords } from "./text";

export const PASSAGE_TYPES = ["method", "definition", "cause", "contrast", "evidence", "judgement", "general"] as const;
export type PassageType = (typeof PASSAGE_TYPES)[number];
export type QuestionType = PassageType | "whole";

export const BASE_SCORE: Record<PassageType, number> = {
  method: 30,
  definition: 22,
  cause: 30,
  contrast: 26,
  evidence: 24,
  judgement: 24,
  general: 8,
};

const METHOD =
  /\b(?:i|we)\s+(?:then\s+|also\s+|first\s+)?(?:used|measured|collected|interviewed|chose|selected|calculated|tested|compared|surveyed|recorded|sampled|coded|built|designed)\b/i;
const DEFINITIONS = [
  /\b(?:is|are|can be|was)\s+(?:usually\s+|often\s+)?defined as\b/i,
  /\brefers? to\b/i,
  /\b(?:is|are)\s+known as\b/i,
  /\bmeans that\b/i,
];
const CAUSE =
  /\b(?:because|therefore|consequently|as a result|due to|leads? to|led to|causes?|caused|results? in|resulted in)\b/i;
/**
 * Both sides must be in the sentence, because the question asks about the two things in it. "However, …",
 * "…, though." and "Despite this, …" point back to an earlier sentence, so they do not count.
 */
const CONTRAST = [
  /\b(?:although|(?<!\bas\s)though(?=\s)|whereas|rather than)\b/i,
  /\b(?:unlike|despite|in contrast (?:to|with))\b(?!\s+(?:this|that|these|those|it|them)\s*,)/i,
  /;\s*(?:however|nevertheless|in contrast|on the other hand)\b/i,
  /\bon (?:the )?one hand\b.*\bon the other\b/is,
];
const EVIDENCE = [
  /\baccording to\b/i,
  /\b(?:studies|data|statistics|researchers?|census)\b/i,
  // Not the verb, as in "readers who would never study a table".
  /(?<!\b(?:to|will|would|can|could|may|might|must|should|not|never|who|i|we|you|they)\s+)\b(?:study|survey|experiment)\b/i,
  /\d\s*(?:%|percent\b|per cent\b)/i,
  /\(\p{Lu}[\p{L}'’-]+(?:\s+et al\.?|\s+(?:and|&)\s+\p{Lu}[\p{L}'’-]+)?,?\s+\d{4}[a-z]?\)/u,
];
const JUDGEMENT =
  /\b(?:should|must|ought to|shows?|showed|suggests?|demonstrates?|proves?|argues?|clearly|the best|the worst|the most|more important|failed|succeeded|justified|unfair|fair)\b/i;

const PRONOUN = /^(?:i|we|you|he|she|it|they|this|these|that|those|such|which|who|what|there|one)\b/i;

/** The thing being defined, or null if the words before the phrase are not a usable term. */
export function definitionTerm(sentence: string): string | null {
  for (const pattern of DEFINITIONS) {
    const match = pattern.exec(sentence);
    if (!match) continue;
    let term = sentence.slice(0, match.index).replace(/\s+/g, " ").trim();
    term = term.replace(/^(?:here|in general)\b,?\s*/i, "").replace(/^(?:the|an|a)\s+/i, "").replace(/^term\s+/i, "");
    term = term.replace(/^["'“‘]+|["'”’,]+$/g, "").trim();
    const count = countWords(term);
    if (count < 1 || count > 4 || PRONOUN.test(term)) continue;
    const parts = term.split(" ");
    const name = parts.length > 1 && parts.every((part) => /^\p{Lu}/u.test(part));
    const abbreviation = /^\p{Lu}[\p{Lu}\p{N}]/u.test(term);
    return name || abbreviation ? term : term.charAt(0).toLowerCase() + term.slice(1);
  }
  return null;
}

export function classify(sentence: string): { type: PassageType; term: string | null } {
  if (METHOD.test(sentence)) return { type: "method", term: null };
  const term = definitionTerm(sentence);
  if (term) return { type: "definition", term };
  if (CAUSE.test(sentence)) return { type: "cause", term: null };
  if (CONTRAST.some((pattern) => pattern.test(sentence))) return { type: "contrast", term: null };
  if (EVIDENCE.some((pattern) => pattern.test(sentence))) return { type: "evidence", term: null };
  if (JUDGEMENT.test(sentence)) return { type: "judgement", term: null };
  return { type: "general", term: null };
}
