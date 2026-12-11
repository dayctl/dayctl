import type { CalendarEvent, EventDateWindow, RangeFailure } from "../event.types";
import { eventOverlapsDates } from "../utils/eventRange";

export const MAX_RANGE_MONTHS = 12;

export interface RangeChunk {
  events: CalendarEvent[];
  failures: RangeFailure[];
  stale: boolean;
}

export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function nextMonth(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
}

export function previousMonth(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
}

export function monthWindow(key: string): EventDateWindow {
  return { startDate: `${key}-01`, endDate: `${nextMonth(key)}-01` };
}

function previousDay(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

export function monthsCovering(window: EventDateWindow): string[] {
  const months: string[] = [];
  const last = monthOf(previousDay(window.endDate));

  for (let key = monthOf(window.startDate); key <= last; key = nextMonth(key)) {
    months.push(key);
  }

  return months;
}

export function groupRuns(months: readonly string[]): string[][] {
  const runs: string[][] = [];

  for (const month of months) {
    const run = runs[runs.length - 1];

    if (run && nextMonth(run[run.length - 1]) === month && run.length < MAX_RANGE_MONTHS) {
      run.push(month);
    } else {
      runs.push([month]);
    }
  }

  return runs;
}

export function createEventRangeCache(capacity: number) {
  const chunks = new Map<string, RangeChunk>();

  return {
    get(key: string) {
      const chunk = chunks.get(key);

      if (chunk) {
        chunks.delete(key);
        chunks.set(key, chunk);
      }

      return chunk;
    },
    peek: (key: string) => chunks.get(key),
    put(key: string, chunk: RangeChunk) {
      chunks.delete(key);
      chunks.set(key, chunk);

      for (const oldest of chunks.keys()) {
        if (chunks.size <= capacity) break;
        chunks.delete(oldest);
      }
    },
    markStale() {
      for (const chunk of chunks.values()) chunk.stale = true;
    },
    clear: () => chunks.clear(),
    keys: () => [...chunks.keys()],
    upsert(event: CalendarEvent) {
      for (const [key, chunk] of chunks) {
        const others = chunk.events.filter((item) => item.id !== event.id);
        chunk.events = eventOverlapsDates(event, monthWindow(key)) ? [...others, event] : others;
      }
    },
    remove(id: string) {
      for (const chunk of chunks.values()) {
        chunk.events = chunk.events.filter((item) => item.id !== id);
      }
    },
    collect(keys: readonly string[]) {
      const events = new Map<string, CalendarEvent>();
      const failures = new Map<string, RangeFailure>();

      for (const key of keys) {
        const chunk = chunks.get(key);

        for (const event of chunk?.events ?? []) events.set(event.id, event);
        for (const failure of chunk?.failures ?? []) failures.set(failure.seriesId, failure);
      }

      return { events: [...events.values()], failures: [...failures.values()] };
    },
  };
}

export type EventRangeCache = ReturnType<typeof createEventRangeCache>;
