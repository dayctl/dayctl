import type { Page } from "@playwright/test";

import type { FixtureBridge } from "./overlapBridge";
import { openOverlapCalendar } from "./overlapFixture";

export async function openCalendarAccounts(
  page: Page,
  options: Parameters<typeof openOverlapCalendar>[2] = {},
) {
  await openOverlapCalendar(page, [], { animationsEnabled: false, ...options });
  await page.addInitScript(() => {
    const { handlers, emit } = (window as unknown as { fixture: FixtureBridge }).fixture;
    const calendar = (id: string, source = "local", level = "owner") => ({
      id,
      name: id,
      color: "#64748b",
      source,
      accessLevel: level,
      visible: true,
      isDefault: id === "Personal",
      accountId: source === "local" ? null : source,
      accountEmail: source === "local" ? null : `person@${source}.example`,
      groupId: null as string | null,
      groupVisible: true,
    });
    const account = (id: string, serverUrl: string | null = null) => ({
      id,
      provider: id,
      email: `person@${id}.example`,
      displayName: null,
      serverUrl,
      status: "connected",
      lastSyncedAt: null,
      syncError: null,
      managesCalendars: true,
      pendingCount: 0,
      conflictCount: 0,
    });
    const provider = (id: string, available = true) => ({
      provider: id,
      availability: { available, reason: null },
      capabilities: { listAccess: id === "google", manageAccess: id === "google" },
    });
    let calendars = [
      calendar("Personal"),
      calendar("Reading"),
      calendar("Work", "google"),
      calendar("Plans", "google"),
      calendar("Borrowed", "google", "writer"),
    ];
    const accounts = [account("google")];
    const groups = [{ id: "projects", name: "Projects", collapsed: false, visible: true }];
    const shared = new Map<string, string>();
    const change = () => emit("dayctl://calendar-data-changed");
    const rules = (id: string) => [
      {
        id: "me",
        kind: "user",
        address: "person@google.example",
        role: "owner",
        editable: false,
      },
      ...(shared.has(id)
        ? [
            {
              id: "new",
              kind: "user",
              address: "new@example.com",
              role: shared.get(id),
              editable: true,
            },
          ]
        : []),
    ];
    const backend: Record<string, (args: never) => unknown> = {
      list_calendars: () => calendars,
      list_calendar_groups: () => groups,
      list_accounts: () => [...accounts],
      google_setup_status: () => ({ configured: true, message: "" }),
      list_calendar_providers: () => [
        provider("google"),
        provider("outlook", false),
        provider("caldav"),
        provider("ics"),
      ],
      place_calendar: ({
        calendarId,
        groupId,
        order,
      }: {
        calendarId: string;
        groupId: string | null;
        order: string[];
      }) => {
        calendars = order.map((id) => {
          const item = calendars.find((entry) => entry.id === id)!;
          return id === calendarId ? { ...item, groupId } : item;
        });
        change();
      },
      update_calendar_presentation: (args: { update: { id: string; visible: boolean } }) => {
        calendars = calendars.map((item) =>
          item.id === args.update.id ? { ...item, ...args.update } : item,
        );
        change();
        return calendars.find((item) => item.id === args.update.id);
      },
      connect_caldav: () => {
        accounts.push(account("caldav", "https://caldav.icloud.com/"));
        calendars = [...calendars, calendar("Home", "caldav"), calendar("Family", "caldav")];
        change();
        return accounts[1];
      },
      calendar_access: ({
        id,
        change: next,
      }: {
        id: string;
        change?: { kind: string; role: string };
      }) => {
        if (next) {
          if (id === "Plans" && !(window as { online?: boolean }).online) {
            return Promise.reject(
              Object.assign(new Error("You are offline."), { code: "OFFLINE" }),
            );
          }
          if (next.kind === "remove") shared.delete(id);
          else shared.set(id, next.role);
        }
        return rules(id);
      },
    };
    Object.assign(handlers, backend);
  });
  await page.reload();
  await page.getByRole("checkbox", { name: "Show Reading" }).waitFor();
}

export const callsTo = (page: Page, command: string) =>
  page.evaluate(
    (name) =>
      (window as unknown as { nativeCalls: [string, unknown][] }).nativeCalls
        .filter(([called]) => called === name)
        .map(([, args]) => args),
    command,
  );

export const calendarOrder = (page: Page) =>
  page
    .locator("[data-calendar-id]:not(.ds-drag-overlay)")
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-calendar-id")));
