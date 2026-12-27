import { expect, it, vi } from "vitest";

import { createRegistryCommandLine } from "../../../app/commands/commandLine/registryCommandLine";
import type { ReminderController } from "../../reminders/reminderContext";
import { createReminderCommands } from "./calendarReminderCommands";

const reminder = (id: string) => ({ id, title: id }) as ReminderController["active"][number];

function setup(active: ReminderController["active"]) {
  const snooze = vi.fn(() => Promise.resolve());
  const dismiss = vi.fn(() => Promise.resolve());
  const setHistoryOpen = vi.fn();
  const sendTest = vi.fn(() => Promise.resolve(true));
  const reminders = {
    supported: true,
    active,
    snooze,
    dismiss,
    sendTest,
    setHistoryOpen,
  } as unknown as ReminderController;
  const commands = createReminderCommands({ reminders, snoozeMinutes: 10, run: vi.fn() });
  const line = createRegistryCommandLine(commands, {});

  return {
    snooze,
    dismiss,
    sendTest,
    setHistoryOpen,
    parse: (text: string) => line.parse(text),
    execute: (text: string) => {
      const parsed = line.parse(text);
      if (!parsed.ok) throw new Error(parsed.message);
      commands[parsed.action.id]?.execute(undefined, parsed.action.argument);
    },
  };
}

it("acts on the newest reminder with the default or a chosen snooze", () => {
  const { snooze, dismiss, sendTest, setHistoryOpen, execute, parse } = setup([
    reminder("old"),
    reminder("new"),
  ]);

  execute("snooze");
  execute("snooze 30");
  execute("dismiss");
  execute("notifications");
  execute("notifications test");

  expect(snooze.mock.calls).toEqual([
    ["new", undefined],
    ["new", 30],
  ]);
  expect(dismiss).toHaveBeenCalledWith("new");
  expect(setHistoryOpen).toHaveBeenCalledWith(true);
  expect(sendTest).toHaveBeenCalledOnce();
  expect(parse("snooze 7").ok).toBe(false);
});

it("explains why nothing can be snoozed", () => {
  expect(setup([]).parse("snooze")).toMatchObject({
    ok: false,
    message: "No reminder is showing.",
  });
});
