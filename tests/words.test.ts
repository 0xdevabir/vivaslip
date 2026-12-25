import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * VivaSlip is not a detector and gives no verdict. This test reads every piece of
 * interface text in src and refuses words that would say otherwise.
 */
const banned =
  /\b(?:cheat\w*|suspicious\w*|suspect\w*|flag(?:s|ged|ging)?|detect\w*|authentic\w*|integrity scores?|ai[- ]written|ai[- ]generated|plagiari\w*|compliant|certified)\b/gi;

/** The only sentences that may use those words, exactly as written. */
export const allowed = [
  "does not detect cheating or AI",
  "It does not detect cheating or AI",
  "VivaSlip is not a detector",
];

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return files(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

export function interfaceText(source: string, name = "x.tsx"): string[] {
  const out: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isJsxText(node) || ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) out.push(node.text);
    else if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) out.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  return out;
}

export function problems(text: string): string[] {
  let rest = text.replace(/\s+/g, " ");
  for (const sentence of allowed) rest = rest.replaceAll(sentence, "");
  return rest.match(banned) ?? [];
}

describe("word check", () => {
  it("finds banned words in interface text", () => {
    expect(interfaceText(`<p>This looks suspicious</p>`).flatMap(problems)).toEqual(["suspicious"]);
    expect(interfaceText("const a = `GDPR compliant ${x} certified`").flatMap(problems)).toEqual(["compliant", "certified"]);
    expect(problems("VivaSlip does not detect cheating or AI, does not")).toEqual([]);
  });

  it("src has none", () => {
    const found = files(path.resolve("src")).flatMap((file) =>
      interfaceText(fs.readFileSync(file, "utf8"), file)
        .flatMap(problems)
        .map((word) => `${path.relative(".", file)}: ${word}`),
    );
    expect(found).toEqual([]);
  });
});
