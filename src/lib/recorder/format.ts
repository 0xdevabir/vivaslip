/** In order of preference. Chosen by what the browser says it can do, never by its name. */
export const FORMATS = [
  "audio/webm;codecs=opus",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/ogg;codecs=opus",
  "audio/webm",
] as const;

/** Files the server accepts. */
export const FILE_TYPES = ["audio/webm", "audio/mp4", "audio/ogg"] as const;
export type FileType = (typeof FILE_TYPES)[number];

type Recorder = { isTypeSupported?: (type: string) => boolean };

/** An empty string means: let the browser choose. Null means it can't record at all. */
export function chooseFormat(recorder: Recorder | undefined): string | null {
  if (!recorder) return null;
  if (typeof recorder.isTypeSupported !== "function") return "";
  return FORMATS.find((type) => recorder.isTypeSupported!(type)) ?? "";
}

/** "audio/webm;codecs=opus" becomes "audio/webm". Null for anything we don't take. */
export function fileType(mime: string): FileType | null {
  const base = mime.split(";")[0]!.trim().toLowerCase();
  return FILE_TYPES.find((type) => type === base) ?? null;
}
