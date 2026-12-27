import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

export function subscribeToCalendarData(onChange: () => void): Promise<() => void> {
  return listen<string | null>("dayctl://calendar-data-changed", ({ payload }) => {
    if (payload !== getCurrentWindow().label) onChange();
  });
}
