import type { ThemeDefinition } from "../../../../design-system/themes/themes";
import type { Appearance } from "../../../../app/preferences/preferences";

const EVENT_TONES = {
  blue: { surface: "bg-event-blue", text: "bg-event-blue-text" },
  green: { surface: "bg-event-green", text: "bg-event-green-text" },
  yellow: { surface: "bg-event-yellow", text: "bg-event-yellow-text" },
  purple: { surface: "bg-event-purple", text: "bg-event-purple-text" },
  red: { surface: "bg-event-red", text: "bg-event-red-text" },
} as const;

type EventTone = keyof typeof EVENT_TONES;

const CELLS = 21;
const TODAY_CELL = 9;
const EVENTS: Readonly<Record<number, readonly EventTone[]>> = {
  1: ["blue"],
  4: ["green", "yellow"],
  9: ["purple"],
  11: ["red"],
  15: ["blue", "green"],
  18: ["yellow"],
};

interface SettingsThemePreviewProps {
  theme: ThemeDefinition;
  appearance: Appearance;
}

export function SettingsThemePreview({ theme, appearance }: SettingsThemePreviewProps) {
  return (
    <div
      aria-hidden="true"
      data-theme-family={theme.id}
      data-theme={appearance}
      className="flex aspect-[16/10] overflow-hidden rounded-control border border-border bg-background"
    >
      <div className="flex w-1/5 flex-col gap-1.5 border-e border-border bg-surface-muted p-1.5">
        <span className="h-1 w-3/4 rounded-round bg-secondary" />
        <span className="h-1 w-1/2 rounded-round bg-tertiary" />
        <span className="mt-1 size-1.5 rounded-round bg-accent" />
        <span className="size-1.5 rounded-round bg-event-blue-text" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-1/5 items-center gap-1.5 border-b border-border bg-surface px-1.5">
          <span className="h-2 w-1/4 rounded-round bg-accent" />
          <span className="h-1 w-1/6 rounded-round bg-primary" />
          <span className="h-1 w-1/6 rounded-round bg-tertiary" />
        </div>
        <div className="grid flex-1 grid-cols-7 grid-rows-3 bg-surface">
          {Array.from({ length: CELLS }, (_, cell) => (
            <div
              key={cell}
              className={`flex min-w-0 flex-col gap-px border-e border-b border-border p-px ${cell === TODAY_CELL ? "bg-accent-subtle" : ""}`}
            >
              {(EVENTS[cell] ?? []).map((tone) => (
                <span
                  key={tone}
                  className={`flex h-1.5 items-center rounded-sm px-px ${EVENT_TONES[tone].surface}`}
                >
                  <span className={`h-px w-full ${EVENT_TONES[tone].text}`} />
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
