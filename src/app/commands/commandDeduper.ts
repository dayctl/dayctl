import type { CommandId } from "./command.types";

export const DUPLICATE_WINDOW_MS = 300;

export function createCommandDeduper(now: () => number = () => performance.now()) {
  let last: { id: CommandId; time: number } | null = null;

  return function accept(id: CommandId): boolean {
    if (id === "search.open" || id === "palette.open" || id.startsWith("scale.")) return true;

    const time = now();
    if (last?.id === id && time - last.time < DUPLICATE_WINDOW_MS) return false;

    last = { id, time };

    return true;
  };
}
