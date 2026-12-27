import type { Page } from "@playwright/test";

export interface FixtureEvent {
  id: string;
  title: string;
  day: string;
  start: string;
  end: string;
  repeats?: boolean;
}

interface FixtureOptions {
  view?: "day" | "week" | "month";
  appearance?: "light" | "dark";
  font?: "system" | "jetbrains-mono";
  animationsEnabled?: boolean;
  realTimeProfiling?: boolean;
  vimEnabled?: boolean;
  holdCreate?: boolean;
  preferences?: Record<string, string | boolean>;
  configuration?: Record<string, object>;
}

const event = (id: string, title: string, day: string, start: string, end: string) => ({
  id,
  title,
  day: `2026-01-${day}`,
  start,
  end,
});

export const OVERLAP_WEEK: FixtureEvent[] = [
  event("partial-a", "Design review", "05", "09:00", "11:00"),
  event("partial-b", "Customer call", "05", "10:00", "12:00"),
  ...["Planning", "Interview", "Budget", "Support", "Writing"].map((title, index) => ({
    ...event(`same-${index}`, title, "06", "09:00", "10:30"),
    repeats: index === 4,
  })),
  event("outer", "Workshop", "07", "09:00", "13:00"),
  event("inner", "Coffee", "07", "10:00", "11:30"),
  event("innermost", "Photos", "07", "10:30", "11:00"),
  event("chain-a", "Research", "07", "13:30", "15:00"),
  event("chain-b", "Sync", "07", "14:30", "16:00"),
  event("chain-c", "Retro", "07", "15:30", "17:00"),
  event("alone", "Lunch", "08", "12:00", "13:00"),
];

export async function openOverlapCalendar(
  page: Page,
  events: FixtureEvent[] = OVERLAP_WEEK,
  {
    view = "week",
    appearance = "light",
    font = "system",
    animationsEnabled = true,
    realTimeProfiling = false,
    vimEnabled = true,
    holdCreate = false,
    preferences = {},
    configuration,
  }: FixtureOptions = {},
) {
  const fixtureDate = new Date("2026-01-05T08:00:00");

  if (realTimeProfiling) {
    await page.clock.setFixedTime(fixtureDate);
  } else {
    await page.clock.install({ time: fixtureDate });
  }
  await page.addInitScript(
    (setup) => {
      const calendar = {
        id: "local-personal",
        name: "Personal",
        color: "#64748b",
        source: "local",
        accessLevel: "owner",
        visible: true,
        isDefault: true,
        accountId: null,
        accountEmail: null,
      };
      const stored = setup.events.map(({ id, title, day, start, end, repeats }) => ({
        event: {
          id,
          calendarId: calendar.id,
          title,
          startsAt: new Date(`${day}T${start}`).toISOString(),
          endsAt: new Date(`${day}T${end}`).toISOString(),
        },
        occurrence: repeats
          ? { id, seriesId: `${id}-series`, originalStart: "1", revision: "1", modified: false }
          : undefined,
      }));
      const createRequests: object[] = [];
      const configurationWrites: object[] = [];
      const configuration = {
        file: "/fixture/dayctl.toml",
        text: "",
        data: setup.configuration,
        error: null,
        recovered: false,
      };
      let finishCreate: (() => void) | undefined;
      const handlers: Record<string, (args: never) => unknown> = {
        list_calendars: () => [calendar],
        list_events: () => stored.map((item) => item.event),
        list_event_range: () => ({ items: stored, failed: [] }),
        create_event: ({ input }: { input: object }) => {
          createRequests.push(input);
          return new Promise((resolve) => {
            const created = { id: `created-${stored.length}`, ...input };
            finishCreate = () => {
              stored.push({
                event: created as (typeof stored)[number]["event"],
                occurrence: undefined,
              });
              Object.assign(window, { created: input });
              resolve(created);
            };
            if (!setup.holdCreate) finishCreate();
          });
        },
        list_accounts: () => [],
        read_configuration: () => (setup.configuration ? configuration : undefined),
        write_configuration: ({ updates }: { updates: { path: string[]; value: unknown }[] }) => {
          configurationWrites.push(...updates);
          for (const { path, value } of updates) {
            const [section, key] = path;
            const data = { ...configuration.data };
            data[section] = { ...data[section], [key]: value };
            configuration.data = data;
          }
          return { ...configuration };
        },
        delete_event: ({ id }: { id: string }) => {
          stored.splice(
            stored.findIndex((candidate) => candidate.event.id === id),
            1,
          );
          Object.assign(window, {
            deletions: [...((window as { deletions?: string[] }).deletions ?? []), id],
          });
        },
        update_event: ({ id, input }: { id: string; input: object }) => {
          const item = stored.find((candidate) => candidate.event.id === id)!;
          item.event = { ...item.event, ...input };
          return item.event;
        },
      };

      Object.assign(window, {
        createRequests,
        configurationWrites,
        eventStore: stored,
        finishCreate: () => finishCreate?.(),
        isTauri: true,
        __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => undefined },
        __TAURI_INTERNALS__: {
          metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
          transformCallback: () => 1,
          unregisterCallback: () => undefined,
          invoke: (command: string, args: never) =>
            command === "open_settings_window"
              ? Promise.reject(new Error("unavailable"))
              : Promise.resolve(command === "plugin:event|listen" ? 1 : handlers[command]?.(args)),
        },
      });
      localStorage.setItem(
        "dayctl.preferences.v1",
        JSON.stringify({
          version: 1,
          appearance: setup.appearance,
          font: setup.font,
          animationsEnabled: setup.animationsEnabled,
          startupView: setup.view,
          lastView: setup.view,
          firstDayOfWeek: "monday",
          timeFormat: "24h",
          dateFormat: "DD.MM.YYYY",
          eventDuration: 60,
          vimEnabled: setup.vimEnabled,
          visibleHours: { start: 8, end: 18 },
          automaticPatchUpdates: false,
          ...setup.preferences,
        }),
      );
    },
    {
      events,
      view,
      appearance,
      font,
      animationsEnabled,
      vimEnabled,
      holdCreate,
      preferences,
      configuration,
    },
  );
  await page.goto("/");
  if (events.length)
    await page.locator('[data-pager-current] [data-gesture="event"]').first().waitFor();
}

export const eventBlock = (page: Page, id: string) =>
  page.locator(`[data-pager-current] [data-gesture="event"][data-event-id="${id}"]`);
