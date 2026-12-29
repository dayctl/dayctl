import type { CommandId, CommandRegistry } from "../commands/command.types";
import type { KeyboardContext, KeyboardMode } from "../keyboard/keyboardEngine";
import type { StatusBarHint } from "../keyboard/shortcutReference";

export type WorkspaceId = "calendar" | "tasks";

export type RunCommand = (id: CommandId, count?: number, argument?: string) => void;

export interface WorkspaceKeyboard {
  commands: CommandRegistry;
  context: KeyboardContext;
  mode: KeyboardMode;
  pending?: string;
  enabled: boolean;
  busy: boolean;
  panelsLocked: boolean;
  searchUnavailable: boolean;
  activity?: { label: string; hints: readonly StatusBarHint[] };
  interceptKeyDown?: (event: KeyboardEvent) => boolean;
  beforeRun?: (id: CommandId) => boolean;
}
