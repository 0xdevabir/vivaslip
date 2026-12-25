export type DeskAction =
  | "play"
  | "back"
  | "forward"
  | "slower"
  | "faster"
  | "score1"
  | "score2"
  | "score3"
  | "score4"
  | "previous"
  | "next"
  | "talk"
  | "comment"
  | "save"
  | "skip"
  | "undo"
  | "keys";

/** Where the key was pressed. "press" is anything that Space or Enter already works on. */
export type Place = "field" | "press" | "page";

const KEYS: Record<string, DeskAction> = {
  " ": "play",
  j: "back",
  l: "forward",
  "[": "slower",
  "]": "faster",
  "1": "score1",
  "2": "score2",
  "3": "score3",
  "4": "score4",
  arrowup: "previous",
  arrowdown: "next",
  t: "talk",
  c: "comment",
  enter: "save",
  s: "skip",
  z: "undo",
  "?": "keys",
};

export const KEY_HELP: readonly [string, string][] = [
  ["Space", "Play or pause"],
  ["J and L", "Back or forward 5 seconds"],
  ["[ and ]", "Slower or faster"],
  ["1 to 4", "Score, then play the next question"],
  ["Up and Down", "Previous or next question"],
  ["T", "Talk in person, on or off"],
  ["C", "Write a comment. Esc leaves the box"],
  ["Enter", "Save and open the next student"],
  ["S", "Skip for now"],
  ["Z", "Undo the last score"],
  ["?", "Show or hide these keys"],
];

type KeyPress = { key: string; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean; repeat?: boolean };

export function deskAction(press: KeyPress, place: Place, on: boolean): DeskAction | null {
  if (!on || place === "field" || press.ctrlKey || press.altKey || press.metaKey) return null;
  const action = KEYS[press.key.toLowerCase()] ?? null;
  if (place === "press" && (action === "play" || action === "save")) return null;
  // Holding a key down must not score or skip a whole class.
  if (press.repeat && action !== "back" && action !== "forward") return null;
  return action;
}

export function placeOf(target: EventTarget | null): Place {
  if (!(target instanceof Element)) return "page";
  if (target.closest("textarea, select, [contenteditable], input:not([type=checkbox], [type=radio], [type=button], [type=submit])")) return "field";
  return target.closest("button, a, summary, input, audio, [role=button]") ? "press" : "page";
}
