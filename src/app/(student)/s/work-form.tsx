"use client";

import { useRef, useState } from "react";
import { ActionForm, FormMessage, Submit, TextArea } from "@/components/form";
import { countWords } from "@/lib/questions";
import { submitWorkAction } from "../actions";

const MAX_FILE = 10 * 1024 * 1024;

/** Reads the file here in the browser. The file itself is never sent. */
async function readFile(file: File): Promise<string> {
  if (file.size > MAX_FILE) throw new Error("This file is larger than 10 MB. Copy the text and paste it instead.");
  if (/\.txt$/i.test(file.name)) return new TextDecoder("utf-8").decode(await file.arrayBuffer());
  if (/\.docx$/i.test(file.name)) {
    const mammoth = await import("mammoth");
    try {
      return (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
    } catch {
      throw new Error("This Word file could not be read. Copy the text and paste it instead.");
    }
  }
  throw new Error("Choose a .docx or .txt file, or copy the text and paste it.");
}

export function WorkForm({ min, max, maxCharacters }: { min: number; max: number; maxCharacters: number }) {
  const [text, setText] = useState("");
  const [message, setMessage] = useState<{ wrong: boolean; text: string } | null>(null);
  const [reading, setReading] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const count = countWords(text);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    try {
      const value = (await readFile(file)).trim();
      if (!value) throw new Error("There is no text in this file.");
      setText(value);
      setMessage({ wrong: false, text: `Text taken from ${file.name}. Look through it and correct what came out wrong.` });
    } catch (error) {
      setMessage({ wrong: true, text: error instanceof Error ? error.message : "This file could not be read." });
    } finally {
      setReading(false);
      if (picker.current) picker.current.value = "";
    }
  };

  return (
    <ActionForm action={submitWorkAction} className="sheet px-5 py-6 sm:px-8 sm:py-8">
      <h2 className="text-2xl">Your work</h2>
      <p className="mt-3">
        Send the text you handed in. Your questions are made from it, so send the final version. Leave out your name and
        anything private that your teacher doesn&apos;t need.
      </p>
      <div className="mt-5">
        <input
          ref={picker}
          type="file"
          accept=".docx,.txt"
          className="sr-only"
          id="file"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => void choose(event.target.files?.[0])}
        />
        <button type="button" className="btn btn-quiet" disabled={reading} onClick={() => picker.current?.click()}>
          {reading ? "Reading…" : "Open a .docx or .txt file"}
        </button>
        <p className="mt-2 text-[0.9375rem] text-soft">The file stays on your device. Only its text is sent.</p>
        <div aria-live="polite">{message ? <p className={`notice mt-3 ${message.wrong ? "font-semibold" : ""}`}>{message.text}</p> : null}</div>
      </div>
      <div className="mt-6">
        <TextArea
          name="work"
          label="Or paste it here"
          hint={`From ${min} to ${max.toLocaleString("en-GB")} words.`}
          className="input ruled min-h-80 resize-y px-4 sm:px-6"
          rows={14}
          maxLength={maxCharacters}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <p className="tnum mt-2">
          {count.toLocaleString("en-GB")} {count === 1 ? "word" : "words"}
          {count > 0 && count < min ? `, ${min - count} more needed` : ""}
          {count > max ? `, ${(count - max).toLocaleString("en-GB")} too many` : ""}
        </p>
      </div>
      <div className="mt-6 space-y-4">
        <FormMessage />
        <Submit busy="Sending…">Send my work</Submit>
        <p className="text-[0.9375rem] text-soft">You can&apos;t change the text after sending it.</p>
      </div>
    </ActionForm>
  );
}
