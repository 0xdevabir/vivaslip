/** Enough for speech, and a minute stays under 3 MB. */
const RATE = 24_000;

/** One channel, 16 bits a sample. */
export function wavFile(samples: Float32Array, rate: number): ArrayBuffer {
  const file = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(file);
  const word = (at: number, text: string) => [...text].forEach((letter, i) => view.setUint8(at + i, letter.charCodeAt(0)));
  word(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  word(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  word(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, i) => view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, sample)) * 32767), true));
  return file;
}

/**
 * Recordings made in a browser carry no length and no index, so Firefox can't jump inside them at all and Chrome can fail
 * on a file from Firefox. As WAV they play and jump the same way everywhere. Throws when the browser can't read the recording.
 */
export async function asWav(recording: Blob): Promise<{ blob: Blob; seconds: number }> {
  const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await recording.arrayBuffer());
  const mixed = new Float32Array(sound.length);
  for (let c = 0; c < sound.numberOfChannels; c++) sound.getChannelData(c).forEach((sample, i) => (mixed[i] = (mixed[i] ?? 0) + sample / sound.numberOfChannels));
  return { blob: new Blob([wavFile(mixed, sound.sampleRate)], { type: "audio/wav" }), seconds: sound.duration };
}
