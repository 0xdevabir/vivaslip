/** Preparing a text and splitting it. Every position refers to the prepared text. */

const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
const END_MARK = /[.!?]["'”’)\]]*$/;
const REFERENCES = /^\s*(?:references|reference list|bibliography|works cited|sources)\s*:?\s*$/i;

export type Span = { start: number; end: number };

export function prepareText(raw: string): string {
  return raw
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\t\u00a0]/g, " ")
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, "")
    .replace(/ +$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function words(text: string): string[] {
  return text.match(WORD) ?? [];
}

export function countWords(text: string): number {
  return words(text).length;
}

/** Where the reference list starts, or the end of the text. */
export function usedLength(text: string): number {
  let start = 0;
  for (const line of text.split("\n")) {
    if (start > text.length / 2 && REFERENCES.test(line)) return start;
    start += line.length + 1;
  }
  return text.length;
}

function splitOn(text: string, separator: string): Span[] {
  const spans: Span[] = [];
  let start = 0;
  for (const part of text.split(separator)) {
    if (part.trim()) {
      const lead = part.length - part.trimStart().length;
      spans.push({ start: start + lead, end: start + part.trimEnd().length });
    }
    start += part.length + separator.length;
  }
  return spans;
}

export function blocks(text: string): Span[] {
  const used = text.slice(0, usedLength(text));
  let spans: Span[];
  if (used.trimEnd().includes("\n\n")) {
    spans = splitOn(used, "\n\n");
  } else {
    const long = used.split("\n").filter((line) => countWords(line) >= 8);
    const open = long.filter((line) => !END_MARK.test(line.trim()));
    const wrapped = long.length >= 3 && open.length > long.length / 2;
    spans = wrapped ? splitOn(used, "\n\n") : splitOn(used, "\n");
  }
  return spans.filter(({ start, end }) => {
    const block = text.slice(start, end);
    if (countWords(block) <= 12 && !END_MARK.test(block)) return false;
    const visible = block.replace(/\s/g, "").length;
    const letters = block.match(/\p{L}/gu)?.length ?? 0;
    return letters >= visible * 0.7;
  });
}

const ABBREVIATIONS = new Set(
  "e.g i.e al dr mr mrs ms prof vs fig no pp p ch cf st eq ed eds vol approx u.s u.k".split(" "),
);

/** Splits one block. Offsets are relative to `offset`. */
export function sentences(block: string, offset = 0): Span[] {
  const spans: Span[] = [];
  const boundary = /([.!?]+)["'”’)\]]*(?=\s+["'“‘([]?[\p{Lu}\p{N}])/gu;
  let start = 0;
  for (const match of block.matchAll(boundary)) {
    if (match[1] === ".") {
      const before = /\p{L}(?:[\p{L}.]*\p{L})?$/u.exec(block.slice(Math.max(0, match.index - 40), match.index));
      const word = before?.[0].toLowerCase() ?? "";
      if ([...word].length === 1 || ABBREVIATIONS.has(word)) continue;
    }
    const end = match.index + match[0].length;
    spans.push({ start, end });
    start = end;
    while (/\s/.test(block[start] ?? "")) start++;
  }
  if (start < block.length) spans.push({ start, end: block.length });
  return spans.map((s) => ({ start: s.start + offset, end: s.end + offset }));
}

const STOP = new Set(
  "about above after again against almost along already also although always among another because been before being below between both cannot could does doing down during each either else enough especially even ever every from further have having hence here however into itself just least less like made make makes many might more most much must need neither never nevertheless often only other others over perhaps quite rather really same should show showed shows since some something still such than that their theirs them themselves then there therefore these they thing things this those though through thus together toward towards under until upon used using very want were what when where whereas whether which while whose will with within without would your yours essay paper report example result results important significant different people".split(
    " ",
  ),
);

function contentTokens(text: string): string[] {
  return words(text.toLowerCase())
    .map((word) => word.replace(/['’]s$/, ""))
    .filter((word) => (word.match(/\p{L}/gu)?.length ?? 0) >= 5 && !/^\p{N}/u.test(word) && !STOP.has(word));
}

/** Content words of a sentence, each once, in order. */
export function contentWords(text: string): string[] {
  return [...new Set(contentTokens(text))];
}

export function wordUses(text: string): Map<string, number> {
  const uses = new Map<string, number>();
  for (const word of contentTokens(text)) uses.set(word, (uses.get(word) ?? 0) + 1);
  return uses;
}

/** Shared words divided by all words. */
export function overlap(a: readonly string[], b: readonly string[]): number {
  if (!a.length || !b.length) return 0;
  const other = new Set(b);
  const shared = a.filter((word) => other.has(word)).length;
  return shared / (new Set([...a, ...b]).size || 1);
}

export function quotedShare(sentence: string): number {
  let inside = 0;
  for (const match of sentence.matchAll(/"([^"]*)"|“([^”]*)”/g)) inside += (match[1] ?? match[2] ?? "").length;
  return sentence.length ? inside / sentence.length : 0;
}

/** For showing a passage in one line: hard line breaks become spaces. */
export function oneLine(passage: string): string {
  return passage.replace(/\s+/g, " ").trim();
}
