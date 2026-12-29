export type KeyboardMode = "normal" | "visual" | "visualLine" | "insert" | "command";

export type KeyboardContext = "calendar" | "tasks" | "eventEditor";

export const MAX_COUNT = 999;
export const SEQUENCE_TIMEOUT_MS = 3000;

export interface KeyBinding<Command extends string = string> {
  keys: readonly string[];
  modes: readonly KeyboardMode[];
  command: Command;
  group: string;
  description: string;
  argument?: string;
  countable?: boolean;
  repeatable?: boolean;
  hint?: boolean;
}

export interface KeyEngineState {
  keys: readonly string[];
  digits: string;
  at: number;
}

export interface KeyInput {
  token: string;
  mode: KeyboardMode;
  repeat: boolean;
  now: number;
}

export type KeyOutcome<Command extends string> =
  | { type: "ignore" }
  | { type: "consume" }
  | { type: "run"; binding: KeyBinding<Command>; count: number | undefined };

export const INITIAL_KEY_STATE: KeyEngineState = { keys: [], digits: "", at: 0 };

const NAMED_KEYS = new Set(["Enter", "Escape", "Tab"]);

export function getKeyToken(event: Pick<KeyboardEvent, "key" | "shiftKey">): string | null {
  if (event.key === "Tab" && event.shiftKey) {
    return "Shift+Tab";
  }

  return event.key.length === 1 || NAMED_KEYS.has(event.key) ? event.key : null;
}

export function hasPendingKeys(state: KeyEngineState): boolean {
  return state.keys.length > 0 || state.digits !== "";
}

export function formatPendingKeys(state: KeyEngineState): string {
  return `${state.digits}${state.keys.join("")}`;
}

function isPrefix(keys: readonly string[], binding: readonly string[]): boolean {
  return keys.length <= binding.length && keys.every((key, index) => key === binding[index]);
}

function parseCount(digits: string): number | undefined {
  return digits === "" ? undefined : Math.min(Number(digits), MAX_COUNT);
}

export function resolveKey<Command extends string>(
  bindings: readonly KeyBinding<Command>[],
  state: KeyEngineState,
  { token, mode, repeat, now }: KeyInput,
): { state: KeyEngineState; outcome: KeyOutcome<Command> } {
  const active = bindings.filter((binding) => binding.modes.includes(mode));
  const stale = hasPendingKeys(state) && now - state.at > SEQUENCE_TIMEOUT_MS;
  const current = stale ? INITIAL_KEY_STATE : state;
  const reset = (outcome: KeyOutcome<Command>) => ({ state: INITIAL_KEY_STATE, outcome });

  if (token === "Escape" && hasPendingKeys(current)) {
    return reset({ type: "consume" });
  }

  if (repeat) {
    const single = active.find(
      (binding) => binding.keys.length === 1 && binding.keys[0] === token && binding.repeatable,
    );

    return hasPendingKeys(current) || !single
      ? { state: current, outcome: { type: "consume" } }
      : reset({ type: "run", binding: single, count: undefined });
  }

  const startsCount =
    current.keys.length === 0 &&
    /^[0-9]$/.test(token) &&
    (token !== "0" || current.digits !== "") &&
    active.some((binding) => binding.countable);

  if (startsCount) {
    const digits = String(Math.min(Number(current.digits + token), MAX_COUNT));

    return { state: { ...current, digits, at: now }, outcome: { type: "consume" } };
  }

  const candidate = [...current.keys, token];
  const matches = active.filter((binding) => isPrefix(candidate, binding.keys));

  if (matches.length === 0) {
    return reset(
      current.keys.length > 0 || current.digits !== "" ? { type: "consume" } : { type: "ignore" },
    );
  }

  const exact = matches.find((binding) => binding.keys.length === candidate.length);

  if (!exact) {
    return {
      state: { keys: candidate, digits: current.digits, at: now },
      outcome: { type: "consume" },
    };
  }

  if (current.digits !== "" && !exact.countable) {
    return reset({ type: "consume" });
  }

  return reset({ type: "run", binding: exact, count: parseCount(current.digits) });
}
