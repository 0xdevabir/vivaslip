import type { z } from "zod";

export type FormState = { error?: string; ok?: string; fields?: Record<string, string> };
export type FormAction = (previous: FormState, data: FormData) => Promise<FormState>;

export const NOT_DELETED = "Something could not be deleted from the disk, so nothing was finished. Try again. If it happens again, tell the person who runs this server.";

export function fieldErrors(error: z.ZodError): FormState {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) fields[String(issue.path[0] ?? "form")] ??= issue.message;
  return { fields, error: fields.form };
}
