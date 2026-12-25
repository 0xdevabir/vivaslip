import { BASE_SCORE, classify, type PassageType, type QuestionType } from "./classify";
import { DEFAULT_TEMPLATES, type Template } from "./templates";
import { blocks, contentWords, countWords, overlap, prepareText, quotedShare, sentences, usedLength, wordUses } from "./text";

export type GeneratedQuestion = {
  templateId: string;
  type: QuestionType;
  text: string;
  /** Position in the prepared text. Null for a question about the whole work. */
  start: number | null;
  end: number | null;
};

export type Candidate = {
  start: number;
  end: number;
  block: number;
  type: PassageType;
  term: string | null;
  score: number;
  keys: string[];
};

export const RESERVE = 3;

const NOT_ABOUT_CONTENT = /\bthis (?:essay|paper|report|assignment|section)\b/i;
const WEB_ADDRESS = /https?:\/\/|\bwww\.|\b[\w-]+\.(?:com|org|net|edu|gov|io)\b/i;
const VAGUE_START = /^["'“‘([]*(?:this|these|that|those|it|they|he|she|such)\b/i;

type Limits = { minWords: number; maxWords: number; maxQuoted: number };
const STRICT: Limits = { minWords: 10, maxWords: 45, maxQuoted: 0.4 };
const RELAXED: Limits = { minWords: 7, maxWords: 60, maxQuoted: 0.8 };

/** Expects prepared text. Returns every sentence a question may be about, in text order. */
export function findCandidates(text: string, prompt = "", limits: Limits = STRICT): Candidate[] {
  const list = blocks(text);
  const uses = wordUses(text.slice(0, usedLength(text)));
  const promptText = prepareText(prompt);
  const promptSentences = promptText
    ? promptText.split("\n").flatMap((line) => sentences(line).map((s) => contentWords(line.slice(s.start, s.end))))
    : [];
  const found: Candidate[] = [];

  list.forEach((span, block) => {
    for (const { start, end } of sentences(text.slice(span.start, span.end), span.start)) {
      const sentence = text.slice(start, end);
      const length = countWords(sentence);
      if (length < limits.minWords || length > limits.maxWords) continue;
      if (!/[.!]["'”’)\]]*$/.test(sentence) || WEB_ADDRESS.test(sentence) || NOT_ABOUT_CONTENT.test(sentence)) continue;
      const keys = contentWords(sentence);
      if (keys.length < 2) continue;
      const quoted = quotedShare(sentence);
      if (quoted > limits.maxQuoted) continue;
      if (promptSentences.some((other) => overlap(keys, other) >= 0.6)) continue;

      const { type, term } = classify(sentence);
      let score = BASE_SCORE[type];
      score += length >= 15 && length <= 32 ? 10 : 4;
      score += Math.min(12, 3 * keys.filter((word) => (uses.get(word) ?? 0) >= 2).length);
      if (/\p{N}/u.test(sentence) || /[\p{Ll},]\s+\p{Lu}\p{L}/u.test(sentence)) score += 4;
      if (list.length >= 4 && (block === 0 || block === list.length - 1)) score -= 6;
      if (VAGUE_START.test(sentence)) score -= 10;
      if (quoted >= 0.15) score -= 8;
      found.push({ start, end, block, type, term, score, keys });
    }
  });
  return found;
}

function choose(text: string, wanted: number, count: number, prompt: string, active: readonly Template[]): Candidate[] {
  const chosen: Candidate[] = [];
  const length = Math.max(1, usedLength(text));
  const zone = (c: Candidate) => Math.floor((c.start * count) / length);

  for (const limits of [STRICT, RELAXED]) {
    if (chosen.length >= wanted) break;
    const pool = findCandidates(text, prompt, limits).filter((c) => active.some((item) => item.type === c.type));
    while (chosen.length < wanted) {
      let best: Candidate | null = null;
      let bestScore = -Infinity;
      for (const c of pool) {
        if (chosen.some((other) => other.start === c.start || overlap(other.keys, c.keys) >= 0.5)) continue;
        let score = c.score;
        for (const other of chosen) {
          if (other.type === c.type) score -= 12;
          if (other.block === c.block) score -= 10;
          if (zone(other) === zone(c)) score -= 10;
        }
        if (score > bestScore) [best, bestScore] = [c, score];
      }
      if (!best) break;
      chosen.push(best);
    }
  }
  return chosen;
}

function bestKeys(keys: readonly string[], uses: Map<string, number>): string {
  const weight = (word: string) => Math.min(uses.get(word) ?? 0, 5) * (word.length >= 8 ? 1.2 : 1);
  return [...keys]
    .sort((a, b) => weight(b) - weight(a))
    .slice(0, 2)
    .map((word) => `“${word}”`)
    .join(" or ");
}

/** Picks a template that this student has not had yet, and fills it in. */
export function fillTemplate(
  target: Candidate | null,
  options: { templates: readonly Template[]; seed: number; used: Set<string>; uses: Map<string, number> },
): GeneratedQuestion {
  const type: QuestionType = target?.type ?? "whole";
  const list = options.templates.filter((item) => item.on && item.type === type);
  if (!list.length) throw new Error(`No active question for ${type}`);
  const first = options.seed % list.length;
  let template = list[first]!;
  for (let i = 0; i < list.length; i++) {
    const next = list[(first + i) % list.length]!;
    if (!options.used.has(next.id)) {
      template = next;
      break;
    }
  }
  options.used.add(template.id);
  // Functions as replacements, so "$&" in a student's text stays plain text.
  const text = template.text
    .replaceAll("{term}", () => target?.term ?? "")
    .replaceAll("{keys}", () => bestKeys(target?.keys ?? [], options.uses));
  return { templateId: template.id, type, text, start: target?.start ?? null, end: target?.end ?? null };
}

export type GenerateOptions = { count: number; seed: number; prompt?: string; templates?: readonly Template[] };

/**
 * Chooses sentences and asks about them. Rules only: the same text, seed and
 * templates always give the same questions. Expects prepared text.
 */
export function generate(text: string, options: GenerateOptions): { main: GeneratedQuestion[]; reserve: GeneratedQuestion[] } {
  const { count, seed, prompt = "", templates = DEFAULT_TEMPLATES } = options;
  const active = templates.filter((item) => item.on);
  const chosen = choose(text, count + RESERVE, count, prompt, active);
  const targets: { main: (Candidate | null)[]; reserve: (Candidate | null)[] } = {
    main: chosen.slice(0, count).sort((a, b) => a.start - b.start),
    reserve: chosen.slice(count),
  };
  while (targets.main.length < count) targets.main.push(null);
  while (targets.reserve.length < RESERVE) targets.reserve.push(null);

  const shared = { templates, seed, used: new Set<string>(), uses: wordUses(text.slice(0, usedLength(text))) };
  return {
    main: targets.main.map((target) => fillTemplate(target, shared)),
    reserve: targets.reserve.map((target) => fillTemplate(target, shared)),
  };
}
