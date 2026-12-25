import { createHash, createHmac } from "node:crypto";

/** The maths of the random draw. Anyone with the seed and the list gets the same result. */
export const METHOD = "1";

export const drawCount = (listed: number, percent: number): number => Math.max(1, Math.ceil((listed * percent) / 100));

export const drawKey = (seedHex: string, labelKey: string): string => createHmac("sha256", Buffer.from(seedHex, "hex")).update(labelKey).digest("hex");

export function drawOrder<T extends { labelKey: string }>(seedHex: string, list: readonly T[]): T[] {
  return list
    .map((item) => ({ item, key: drawKey(seedHex, item.labelKey) }))
    .sort((a, b) => (a.key < b.key ? -1 : 1))
    .map(({ item }) => item);
}

/** The same for the same names in any order. */
export const listHash = (labelKeys: readonly string[]): string => createHash("sha256").update([...labelKeys].sort().join("\n")).digest("hex");
