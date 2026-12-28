import type { useCalendarCommands } from "../hooks/useCalendarCommands";

export function isStatusbarActive(
  vimEnabled: boolean,
  keyboard: Pick<
    ReturnType<typeof useCalendarCommands>,
    "mode" | "context" | "pending" | "eventFocusScope" | "eventHints"
  >,
) {
  return (
    keyboard.mode === "command" ||
    (vimEnabled &&
      (keyboard.context === "eventEditor" ||
        keyboard.mode !== "normal" ||
        keyboard.pending !== "" ||
        keyboard.eventFocusScope ||
        keyboard.eventHints.active))
  );
}
