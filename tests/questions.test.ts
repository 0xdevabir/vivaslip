import { describe, expect, it } from "vitest";
import {
  DEFAULT_TEMPLATES,
  classify,
  definitionTerm,
  findCandidates,
  generate,
  oneLine,
  prepareText,
  sentences,
  templateProblems,
  type GeneratedQuestion,
  type Template,
} from "@/lib/questions";
import { SAMPLE_TEXT as A } from "@/lib/questions/sample";

const B = `My favourite place is the beach. It is sunny. We go there every year. The sand is warm and the water is cold. My brother likes to swim but I like to read. We eat chips on the wall. Then we go home.`;
const C = `Photosynthesis refers to the process plants use to turn light into stored chemical energy. Plants grown under blue light grew taller because blue light is absorbed strongly by chlorophyll. Plants grown under blue light grew much taller because blue light is absorbed very strongly by chlorophyll. We measured the height of twelve bean plants every second day for four weeks. Explain how light colour affects the growth of bean plants in your experiment.`;
const P = `Rivers in the north of the region flood more often because the
hills above them lost most of their tree cover in the last century. We measured
water levels at four bridges every week for three months and wrote them
down in a table. The council should plant new woodland before it
pays for higher walls, although walls protect houses sooner.`;

const short = (list: GeneratedQuestion[]) => list.map((q) => (q.start === null ? q.templateId : `${q.templateId} @${q.start}`));

describe("expected results from the plan", () => {
  it("text A: every candidate with its score, type and place", () => {
    expect(findCandidates(A).map((c) => `${c.score} ${c.type} ${c.block} ${c.start}-${c.end}`)).toEqual([
      "25 general 0 50-153",
      "28 general 1 232-322",
      "38 definition 1 323-417",
      "15 general 1 418-485",
      "52 cause 2 487-620",
      "47 evidence 2 621-732",
      "39 contrast 2 733-827",
      "50 method 3 829-941",
      "31 general 3 942-1066",
      "40 judgement 4 1068-1174",
      "37 judgement 4 1175-1294",
    ]);
    expect(findCandidates(A)[2]?.term).toBe("cesspit");
  });

  it.each([
    [3, 0, ["C1 @487", "M1 @829", "J1 @1068"], ["D1 @323", "E1 @621", "G1 @50"]],
    [3, 1, ["C2 @487", "M2 @829", "J2 @1068"], ["D2 @323", "E2 @621", "G2 @50"]],
    [5, 0, ["G1 @232", "C1 @487", "E1 @621", "M1 @829", "J1 @1068"], ["D1 @323", "T1 @733", "J2 @1175"]],
  ])("text A, count %i, seed %i", (count, seed, main, reserve) => {
    const result = generate(A, { count, seed });
    expect(short(result.main)).toEqual(main);
    expect(short(result.reserve)).toEqual(reserve);
  });

  it("text A: filled-in wording", () => {
    const { reserve } = generate(A, { count: 3, seed: 0 });
    expect(reserve[0]?.text).toBe("Explain “cesspit” to someone who has never heard of it. Give an example that is not in your work.");
    expect(reserve[2]?.text).toBe("Explain this in your own words. Try not to use “river” or “parliament”.");
  });

  it("text B", () => {
    const result = generate(B, { count: 3, seed: 0 });
    expect(short(result.main)).toEqual(["G1 @110", "W1", "W2"]);
    expect(short(result.reserve)).toEqual(["W3", "W4", "W5"]);
    expect(result.main[0]?.text).toContain("Try not to use “brother” or “likes”.");
  });

  it("text C, with and without the assignment text", () => {
    const plain = generate(C, { count: 4, seed: 0 });
    expect(short(plain.main)).toEqual(["D1 @0", "C1 @91", "M1 @297", "E1 @375"]);
    expect(short(plain.reserve)).toEqual(["W1", "W2", "W3"]);
    const prompted = generate(C, {
      count: 4,
      seed: 0,
      prompt: "Explain how light colour affects the growth of bean plants.",
    });
    expect(short(prompted.main)).toEqual(["D1 @0", "C1 @91", "M1 @297", "W1"]);
    expect(short(prompted.reserve)).toEqual(["W2", "W3", "W4"]);
  });

  it("text P: hard line breaks", () => {
    const result = generate(P, { count: 3, seed: 0 });
    expect(result.main.map((q) => `${q.templateId} ${q.start}-${q.end}`)).toEqual(["C1 0-130", "M1 131-231", "T1 232-340"]);
    expect(short(result.reserve)).toEqual(["W1", "W2", "W3"]);
    expect(oneLine(P.slice(0, 130))).toContain("because the hills above");
  });

  it("splits sentences", () => {
    const text = `Dr. Smith met J. K. Rowling at 9 a.m. in St. Ives. They talked, e.g. about books, for 2.5 hours! "Was it fun?" she asked. Yes.`;
    expect(sentences(text).map((s) => text.slice(s.start, s.end))).toEqual([
      "Dr. Smith met J. K. Rowling at 9 a.m. in St. Ives.",
      "They talked, e.g. about books, for 2.5 hours!",
      `"Was it fun?" she asked.`,
      "Yes.",
    ]);
  });

  it("empty text", () => {
    const result = generate("", { count: 2, seed: 0 });
    expect(short(result.main)).toEqual(["W1", "W2"]);
    expect(short(result.reserve)).toEqual(["W3", "W4", "W5"]);
  });
});

describe("rules that hold for every text", () => {
  const cases = Object.entries({ A, B, C, P, empty: "" }).flatMap(([name, text]) =>
    [0, 1, 7].flatMap((seed) => [1, 3, 6].map((count) => ({ name, text, seed, count }))),
  );
  it.each(cases)("$name, seed $seed, count $count", ({ text, seed, count }) => {
    expect(prepareText(text)).toBe(text);
    const result = generate(text, { count, seed });
    expect(result.main).toHaveLength(count);
    expect(result.reserve).toHaveLength(3);
    const all = [...result.main, ...result.reserve];
    for (const q of all) expect(q.text).not.toMatch(/[{}]/);
    const places = all.filter((q) => q.start !== null).map((q) => q.start);
    expect(new Set(places).size).toBe(places.length);
    const spans = findCandidates(text, "", { minWords: 7, maxWords: 60, maxQuoted: 0.8 }).map((c) => `${c.start}-${c.end}`);
    for (const q of all) if (q.start !== null) expect(spans).toContain(`${q.start}-${q.end}`);
    expect(generate(text, { count, seed })).toEqual(result);
  });
});

describe("details", () => {
  it("prepares text the same way twice", () => {
    const messy = "\ufeffOne\u00a0two\t three  \r\n\r\n\r\n\r\nFour\u200b five.\r";
    const once = prepareText(messy);
    expect(once).toBe("One two  three\n\nFour five.");
    expect(prepareText(once)).toBe(once);
  });

  it("finds terms, and refuses pronouns and long subjects", () => {
    expect(definitionTerm("The term “Cognitive load” refers to the effort a task needs.")).toBe("cognitive load");
    expect(definitionTerm("Gross Domestic Product is defined as total output.")).toBe("Gross Domestic Product");
    expect(definitionTerm("GDP refers to total output.")).toBe("GDP");
    expect(definitionTerm("This means that the river rose.")).toBeNull();
    expect(classify("This means that the river rose because it rained.").type).toBe("cause");
  });

  it("sees citations and percentages as evidence", () => {
    expect(classify("Rates fell by 12 per cent.").type).toBe("evidence");
    expect(classify("Rates fell quickly (Lee et al., 2020).").type).toBe("evidence");
  });

  it.each([
    "However, most doctors still believed that disease was carried by bad air rather than by water.",
    "The council should plant new woodland, although walls protect houses sooner.",
    "The first clinic taught students, whereas the second trained midwives.",
    "Even though the washing worked, his colleagues refused it.",
    "Unlike the first clinic, the second trained midwives.",
    "Despite the fines, most parents in the town refused.",
    "In contrast to the first ward, the second had few deaths.",
    "The law was popular in London; however, it was hated in Leicester.",
    "On the one hand the law saved children, and on the other it angered their parents.",
  ])("sees a contrast: %s", (sentence) => expect(classify(sentence).type).toBe("contrast"));

  it.each([
    ["However, he could not explain what the washing removed, and he was slow to publish his results.", "general"],
    ["However, the diagram has only three groups of deaths, and it leaves out how many soldiers were in the hospital each month.", "general"],
    ["However, the town did not simply ignore the disease, since it reported cases quickly and kept patients apart from others.", "general"],
    ["However much it rained, the bridge stayed open.", "general"],
    ["Nevertheless, the parents went on marching.", "general"],
    ["On the other hand, the river was full of fish.", "general"],
    ["In contrast, the second clinic had few deaths.", "general"],
    ["Despite this, the hospital stayed open.", "general"],
    ["The second clinic had few deaths, though.", "general"],
    ["The crowd moved as though it had one mind.", "general"],
    ["However, the council should have acted sooner.", "judgement"],
    ["However, the census counted fewer houses.", "evidence"],
  ])("does not see a contrast: %s", (sentence, type) => expect(classify(sentence).type).toBe(type));

  it.each([
    ["Her coloured diagram, printed in 1858, was made for readers who would never study a table of numbers.", "general"],
    ["He left home to study medicine in Vienna.", "general"],
    ["They survey the river each spring.", "general"],
    ["A later study counted the deaths in both wards.", "evidence"],
    ["The survey reached forty homes.", "evidence"],
    ["Light changed the height of the plants in your experiment.", "evidence"],
  ])("tells a study from the verb: %s", (sentence, type) => expect(classify(sentence).type).toBe(type));

  it("does not read $ patterns in a student's words", () => {
    const text = "Dollar$& refers to a made up brand that sells kitchen goods across several northern regions.";
    expect(generate(text, { count: 1, seed: 0 }).main[0]?.text).toContain("“dollar$&”");
  });

  it("is quick for the longest text", () => {
    const long = Array.from({ length: 48 }, () => A.split("\n\nReferences")[0]).join("\n\n").slice(0, 60_000);
    const start = performance.now();
    generate(prepareText(long), { count: 6, seed: 3 });
    expect(performance.now() - start).toBeLessThan(1500);
  });
});

describe("teacher templates", () => {
  const set = (change: Partial<Template> & { id: string }) =>
    DEFAULT_TEMPLATES.map((item) => (item.id === change.id ? { ...item, ...change } : item));

  it("accepts the defaults", () => expect(templateProblems(DEFAULT_TEMPLATES)).toEqual({}));

  it("explains each mistake", () => {
    expect(templateProblems(set({ id: "M1", text: "Why?" }))).toHaveProperty("M1");
    expect(templateProblems(set({ id: "M1", text: "What does {term} mean to you?" })).M1).toContain("{term}");
    expect(templateProblems(set({ id: "W1", text: "Explain without using {keys} please." })).W1).toContain("{keys}");
    expect(templateProblems(set({ id: "C1", text: "Say more about {topic} please." })).C1).toContain("curly");
    expect(templateProblems(set({ id: "C1", text: "Say it without {keys} please." }))).toEqual({});
    expect(templateProblems(set({ id: "W1", on: false })).all).toContain("at least 6");
  });

  it("skips a type that is switched off", () => {
    const templates = DEFAULT_TEMPLATES.map((item) => ({ ...item, on: item.type !== "cause" }));
    const result = generate(A, { count: 3, seed: 0, templates });
    expect([...result.main, ...result.reserve].some((q) => q.type === "cause")).toBe(false);
  });
});
