"use client";

import { useEffect, useSyncExternalStore } from "react";
import { EMPTY, discard, resume, snapshot, subscribe } from "@/lib/recorder/outbox";
import { useLeaveWarning, type Item } from "./questions";

export function useOutbox(participantId: string) {
  const outbox = useSyncExternalStore(subscribe, snapshot, () => EMPTY);
  useEffect(() => void resume(participantId), [participantId]);
  return outbox;
}

/** Says how many recordings have arrived, and sends the rest. Shows nothing until there is one. */
export function Uploads({ participantId, items }: { participantId: string; items: Item[] }) {
  const outbox = useOutbox(participantId);
  const states = items.map((item) => outbox.results[item.id] ?? item.status);
  const unsent = outbox.waiting.filter((item) => item.stage === "commit").length;
  const answered = unsent + states.filter((status) => status === "committed" || status === "saved").length;
  const saved = states.filter((status) => status === "saved").length;
  const here = outbox.waiting.length;
  useLeaveWarning(here > 0);

  if (!answered && !outbox.error && !here) return null;
  const elsewhere = answered - saved - here;
  return (
    <div className="around notice mb-6" role="status">
      <p className="font-semibold">
        {saved} of {answered} {answered === 1 ? "answer" : "answers"} saved
      </p>
      {here ? (
        <p>
          {outbox.offline ? "There is no connection right now. We keep trying. " : "Your recording is being sent. "}
          {outbox.memoryOnly
            ? "This browser can't store it, so keep this page open until it is saved."
            : "It is stored on this device. If you close this page, open your private link here again within 24 hours."}
        </p>
      ) : null}
      {outbox.error ? <p>{outbox.error}</p> : null}
      {outbox.loaded && !outbox.error && elsewhere > 0 ? (
        <p>
          {elsewhere === 1 ? "One recording has" : `${elsewhere} recordings have`} not arrived yet. If you recorded on another device, open your private link
          there within 24 hours.
        </p>
      ) : null}
    </div>
  );
}

export function ClearDevice({ participantId }: { participantId: string }) {
  useEffect(() => void discard(participantId), [participantId]);
  return null;
}
