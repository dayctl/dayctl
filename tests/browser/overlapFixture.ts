import type { Page } from "@playwright/test";
import { installFixtureBridge } from "./overlapBridge";
import { installFixtureReminders } from "./overlapReminders";
import type { FixtureBridge } from "./overlapBridge";
import { FixtureEvent, FixtureReminder, OVERLAP_WEEK } from "./overlapEvents";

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
  reminders?: FixtureReminder[];
  path?: string;
}

function storePreferences(page: Page, preferences: Record<string, unknown>) {
  return page.addInitScript(
    (setup) =>
      localStorage.setItem(
        "dayctl.preferences.v1",
        JSON.stringify({
          version: 1,
          firstDayOfWeek: "monday",
          timeFormat: "24h",
          dateFormat: "DD.MM.YYYY",
          eventDuration: 60,
          visibleHours: { start: 8, end: 18 },
          automaticPatchUpdates: false,
          ...setup,
        }),
      ),
    preferences,
  );
}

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
    reminders = [],
    path = "/",
  }: FixtureOptions = {},
) {
  const fixtureDate = new Date("2026-01-05T08:00:00");

  if (realTimeProfiling) {
    await page.clock.setFixedTime(fixtureDate);
  } else {
    await page.clock.install({ time: fixtureDate });
  }
  await storePreferences(page, {
    appearance,
    font,
    animationsEnabled,
    startupView: view,
    lastView: view,
    vimEnabled,
    ...preferences,
  });
  await page.addInitScript(installFixtureBridge);
  await page.addInitScript(installFixtureReminders, reminders);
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
      const { handlers, emit, calls } = (window as unknown as { fixture: FixtureBridge }).fixture;
      let pendingOpen: unknown = null;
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
      const backend: Record<string, (args: never) => unknown> = {
        list_calendars: () => [calendar],
        list_events: () => stored.map((item) => item.event),
        list_event_range: () => ({ items: stored, failed: [] }),
        open_calendar_event: ({ target }: { target: unknown }) => {
          pendingOpen = target;
          emit("dayctl://open-event");
        },
        take_pending_open: () => {
          const target = pendingOpen;
          pendingOpen = null;
          return target;
        },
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

      Object.assign(handlers, backend);
      Object.assign(window, {
        createRequests,
        nativeCalls: calls,
        configurationWrites,
        eventStore: stored,
        finishCreate: () => finishCreate?.(),
      });
    },
    {
      events,
      holdCreate,
      configuration,
    },
  );
  await page.goto(path);
  if (events.length && path === "/")
    await page.locator('[data-pager-current] [data-gesture="event"]').first().waitFor();
}

export const eventBlock = (page: Page, id: string) =>
  page.locator(`[data-pager-current] [data-gesture="event"][data-event-id="${id}"]`);
