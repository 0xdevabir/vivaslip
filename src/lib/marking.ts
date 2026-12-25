/** Arithmetic only: answers played at 1.5x, plus 15 seconds a question to read and score. Never a measurement. */
export function estimateSeconds(questionCount: number, answerSeconds: number): number {
  return Math.round((questionCount * answerSeconds) / 1.5 + 15 * questionCount);
}

export function minutesAndSeconds(seconds: number): string {
  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  if (!minutes) return `${rest} s`;
  return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
}

export const DEFAULT_RUBRIC = ["Could not explain", "Explained in part", "Explained", "Explained and went further"] as const;
