import { chooseFormat, fileType, type FileType } from "./format";
import type { EndedReason } from "./machine";
import type { Problem } from "./problems";

/** The browser side of recording. Call these from a button press or a timer, never from an effect. */

export type Take = { blob: Blob; mime: FileType; durationMs: number; reason: EndedReason };

export function whyNot(): Problem | null {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return "insecure";
  return chooseFormat(window.MediaRecorder) === null ? "unsupported" : null;
}

export function askForMicrophone(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });
}

export function isLive(stream: MediaStream | null): stream is MediaStream {
  return stream?.getAudioTracks()[0]?.readyState === "live";
}

/** Throws if the browser can't record in a format the server takes. */
export function record(stream: MediaStream, done: (take: Take) => void): { stop: (reason: EndedReason) => void } {
  const format = chooseFormat(window.MediaRecorder);
  const recorder = new MediaRecorder(stream, { ...(format ? { mimeType: format } : {}), audioBitsPerSecond: 32_000 });
  const parts: Blob[] = [];
  let reason: EndedReason = "finished";
  let startedAt = 0;
  let stoppedAt = 0;

  recorder.ondataavailable = (event) => {
    if (event.data.size) parts.push(event.data);
  };
  recorder.onstop = () => {
    track?.removeEventListener("ended", lost);
    // Trust what the recorder made, not what was asked for.
    const mime = fileType(recorder.mimeType || parts[0]?.type || "");
    done({
      blob: new Blob(mime ? parts : [], { type: mime ?? "audio/webm" }),
      mime: mime ?? "audio/webm",
      durationMs: Math.max(0, Math.round((stoppedAt || performance.now()) - startedAt)),
      reason,
    });
  };
  const stop = (why: EndedReason) => {
    if (recorder.state === "inactive") return;
    reason = why;
    stoppedAt = performance.now();
    recorder.stop();
  };
  const track = stream.getAudioTracks()[0];
  // The recorder may stop by itself when the microphone goes away, so set the reason first.
  const lost = () => {
    reason = "mic_lost";
    stoppedAt ||= performance.now();
    stop("mic_lost");
  };
  track?.addEventListener("ended", lost);
  recorder.onerror = lost;

  // One piece a second, so that most of the answer survives if the microphone is lost.
  recorder.start(1000);
  startedAt = performance.now();
  if (recorder.mimeType && !fileType(recorder.mimeType)) {
    recorder.onstop = null;
    recorder.stop();
    throw new DOMException("No usable format", "NotSupportedError");
  }
  return { stop };
}

/** Calls back with the loudness, 0 to 1, about 15 times a second. */
export function watchLevel(stream: MediaStream, tell: (level: number) => void): () => void {
  const context = new AudioContext();
  context.resume().catch(() => {});
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (const value of samples) sum += value * value;
    tell(Math.min(1, Math.sqrt(sum / samples.length) * 6));
  }, 66);
  return () => {
    clearInterval(timer);
    context.close().catch(() => {});
  };
}

/** Keeps the screen on during questions where the browser can do that. */
export async function keepAwake(): Promise<() => void> {
  try {
    const lock = await navigator.wakeLock.request("screen");
    return () => void lock.release().catch(() => {});
  } catch {
    return () => {};
  }
}
