import type { WorkspaceKeyboard } from "./workspace.types";

export function isStatusbarActive(
  vimEnabled: boolean,
  { mode, context, activity }: Pick<WorkspaceKeyboard, "mode" | "context" | "activity">,
  pending: string,
  focused: boolean,
) {
  return (
    mode === "command" ||
    (vimEnabled &&
      (context === "eventEditor" ||
        mode !== "normal" ||
        activity !== undefined ||
        pending !== "" ||
        focused))
  );
}
