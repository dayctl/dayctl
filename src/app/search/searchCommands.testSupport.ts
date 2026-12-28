import { vi } from "vitest";
import type { Command, CommandRegistry } from "../commands/command.types";

export function command(label: string, enabled = true): Command {
  return {
    label,
    enabled,
    execute: vi.fn(),
  };
}

export function fixture(): CommandRegistry {
  return {
    "event.create": command("Create event"),
    "calendar.today": command("Go to today"),
    "calendar.view.day": command("Day view"),
    "calendar.view.week": command("Week view"),
    "calendar.view.month": command("Month view"),
    "calendar.nextPeriod": command("Next period"),
    "calendar.previousPeriod": command("Previous period"),
    "sidebar.toggle": command("Toggle sidebar"),
    "settings.open": command("Open settings"),
    "help.open": command("Keyboard shortcuts"),
    "updates.check": command("Check for updates"),
  };
}
