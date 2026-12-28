import { useState } from "react";

import type { CommandCall, CommandId } from "../../../app/commands/command.types";
import { addToHistory } from "../../../app/commands/commandLine/commandHistory";
import type { CommandLineDefinition } from "../../../app/commands/commandLine/commandLine.types";

export function useCalendarCommandLine(vimEnabled: boolean) {
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState(vimEnabled);
  const [history, setHistory] = useState<readonly string[]>([]);

  if (vimEnabled !== profile) {
    setProfile(vimEnabled);
    setOpen(false);
  }

  const close = () => setOpen(false);

  return {
    open,
    show: () => setOpen(true),
    close,
    connect: (
      definition: CommandLineDefinition<CommandCall>,
      run: (id: CommandId, count?: number, argument?: string) => void,
    ) => ({
      open,
      definition,
      history,
      execute: ({ id, argument, line }: CommandCall) => {
        close();
        setHistory((lines) => addToHistory(lines, line));
        run(id, undefined, argument);
      },
      cancel: close,
    }),
  };
}
