import { formatDuration } from "../../../shared/formatters";
import { TASK_ESTIMATE } from "./taskValidation";

const DURATION = /^(?:(\d{1,2})\s*h(?:ours?)?)?\s*(?:(\d{1,4})\s*(?:m(?:in(?:utes?)?)?)?)?$/;

export const ESTIMATE_CHOICES = [15, 30, 45, 60, 90, 120, 180, 240] as const;

export function parseEstimate(text: string): number | null {
  const match = DURATION.exec(text.trim().toLowerCase());
  if (!match || (match[1] === undefined && match[2] === undefined)) return null;

  const minutes = Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0);

  return minutes >= TASK_ESTIMATE.min && minutes <= TASK_ESTIMATE.max ? minutes : null;
}

export function describeEstimate(minutes: number | null): string {
  return minutes === null ? "No estimate" : formatDuration(minutes);
}
