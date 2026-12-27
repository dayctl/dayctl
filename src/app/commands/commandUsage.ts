import { COMMAND_IDS } from "./commandCatalog";
import type { CommandId } from "./command.types";

const STORAGE_KEY = "dayctl.command-usage";
const HALF_LIFE_MS = 7 * 24 * 60 * 60 * 1000;
const LIMIT = 5;

type CommandUsage = Partial<Record<CommandId, { count: number; last: number }>>;

function readUsage(): CommandUsage {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as CommandUsage | null;

    return Object.fromEntries(
      COMMAND_IDS.flatMap((id) => {
        const entry = stored?.[id];

        return Number.isFinite(entry?.count) && Number.isFinite(entry?.last) ? [[id, entry]] : [];
      }),
    );
  } catch {
    return {};
  }
}

export function recordCommand(id: CommandId, now = Date.now()): void {
  const usage = readUsage();
  const count = (usage[id]?.count ?? 0) + 1;

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...usage, [id]: { count, last: now } }));
  } catch {
    return;
  }
}

export function getFrequentCommands(now = Date.now()): CommandId[] {
  const usage = readUsage();
  const score = (id: CommandId) => {
    const { count, last } = usage[id]!;

    return count * 0.5 ** ((now - last) / HALF_LIFE_MS);
  };

  return (Object.keys(usage) as CommandId[])
    .sort((left, right) => score(right) - score(left))
    .slice(0, LIMIT);
}
