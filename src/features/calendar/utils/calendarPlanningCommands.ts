import type { CommandRegistry } from "../../../app/commands/command.types";
import type { useKeymap } from "../../../app/keyboard/useKeymap";
import type { WorkspaceKeyboard } from "../../../app/workspace/workspace.types";

export function getPlanningActivity(
  { profile, shortcuts }: Pick<ReturnType<typeof useKeymap>, "profile" | "shortcuts">,
  timed: boolean,
): WorkspaceKeyboard["activity"] {
  const length = [shortcuts["task.lengthen"], shortcuts["task.shorten"]].filter(Boolean).join(" ");

  return {
    label: "PLACE TASK",
    hints: [
      { keys: profile === "vim" ? "h j k l" : "← ↑ ↓ →", description: "Move" },
      ...(timed && length ? [{ keys: length, description: "Length" }] : []),
      { keys: "↵", description: "Place" },
      { keys: "Esc", description: "Cancel" },
    ],
  };
}

interface PlanningCommandsOptions {
  confirm: () => void;
  cancel: () => void;
  resize: (steps: number) => void;
}

const REFUSED = {
  enabled: false,
  unavailable: "Place the task first, or press Escape.",
  execute: () => {},
};

export function createPlanningCommands({
  confirm,
  cancel,
  resize,
}: PlanningCommandsOptions): CommandRegistry {
  return {
    "event.open": { label: "Place the task here", execute: confirm },
    "selection.create": { execute: confirm },
    "event.escape": { execute: cancel },
    "task.lengthen": { execute: (count = 1) => resize(count) },
    "task.shorten": { execute: (count = 1) => resize(-count) },
    "event.create": REFUSED,
    "event.edit": REFUSED,
    "event.paste": REFUSED,
    "event.delete": REFUSED,
    "event.focus": REFUSED,
    "task.place": REFUSED,
    "task.plan": REFUSED,
  };
}
