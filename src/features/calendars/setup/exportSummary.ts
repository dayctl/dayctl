import type { ExportResult } from "./transfer.types";

const count = (value: number, noun: string) => `${value} ${noun}${value === 1 ? "" : "s"}`;

export function describeExport({ file, count: events, skipped, unsent }: ExportResult) {
  const notes = [
    skipped > 0 && `${count(skipped, "event")} could not be exported.`,
    unsent > 0 && `${count(unsent, "change")} not synced yet may be missing.`,
  ].filter(Boolean);

  return {
    title: `Exported ${count(events, "event")} to Downloads`,
    detail: [file, ...notes].join(". "),
  };
}
