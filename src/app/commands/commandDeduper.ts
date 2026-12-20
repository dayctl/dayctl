import type { CommandId } from "./command.types";

export const DUPLICATE_WINDOW_MS = 300;

export function createCommandDeduper(now: () => number = () => performance.now()) {
  const last = new Map<CommandId, number>();

  return function accept(id: CommandId): boolean {
    if (id === "search.open" || id === "palette.open") return true;

    const time = now();
    const previous = last.get(id);

    if (previous !== undefined && time - previous < DUPLICATE_WINDOW_MS) {
      return false;
    }

    last.set(id, time);

    return true;
  };
}
