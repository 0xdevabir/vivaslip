import { randomBytes, randomInt } from "node:crypto";

export function newId(): string {
  return randomBytes(16).toString("base64url");
}

/** No 0/O, 1/I/L, 5/S, 2/Z or 8/B, so a code can be read aloud or copied from a board. */
export const CODE_ALPHABET = "ACDEFGHJKMNPQRTUVWXY34679";

export function newCode(): string {
  let code = "";
  for (let i = 0; i < 8; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}
