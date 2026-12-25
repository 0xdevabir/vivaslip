import { expect, test } from "vitest";
import { wavFile } from "@/lib/wav";

test("a WAV file has the right header, length and samples", () => {
  const file = Buffer.from(wavFile(new Float32Array([0, 1, -1, 2, 0.5]), 24_000));
  expect(file.length).toBe(54);
  expect(file.toString("latin1", 0, 4) + file.toString("latin1", 8, 16) + file.toString("latin1", 36, 40)).toBe("RIFFWAVEfmt data");
  expect(file.readUInt32LE(4)).toBe(46);
  expect(file.readUInt32LE(24)).toBe(24_000);
  expect(file.readUInt32LE(28)).toBe(48_000);
  expect(file.readUInt32LE(40)).toBe(10);
  expect([0, 1, 2, 3, 4].map((i) => file.readInt16LE(44 + i * 2))).toEqual([0, 32767, -32767, 32767, 16384]);
});
