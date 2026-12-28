import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { AccountRepository } from "../../accounts/accountRepository";
import { CalendarAccountsProvider } from "../../accounts/hooks/CalendarAccountsProvider";
import type { AccessChange, AccessRule, Calendar } from "../calendar.types";
import { CalendarAccessDialog } from "./CalendarAccessDialog";
import type { CalendarAccessDialogProps } from "./CalendarAccessDialog";

afterEach(cleanup);

const calendar: Calendar = {
  id: "team",
  name: "Team",
  color: "#336699",
  source: "google",
  accessLevel: "owner",
  visible: true,
  isDefault: false,
  accountId: "account",
  accountEmail: "person@example.com",
};

const rules: AccessRule[] = [
  { id: "me", kind: "user", address: "person@example.com", role: "owner", editable: false },
  { id: "guest", kind: "user", address: "guest@example.com", role: "reader", editable: true },
];

function setup(managesCalendars: boolean, props: Partial<CalendarAccessDialogProps> = {}) {
  const reconnect = vi.fn(() => new Promise<never>(() => undefined));
  const access = vi.fn().mockResolvedValue(rules);
  const accounts = {
    list: () => Promise.resolve([{ id: "account", provider: "google", managesCalendars }]),
    setupStatus: () => Promise.resolve({ configured: true, message: "" }),
    providerInfo: () =>
      Promise.resolve([
        {
          provider: "google",
          availability: { available: true, reason: null },
          capabilities: { listAccess: true, manageAccess: true },
        },
      ]),
    subscribe: () => Promise.resolve(() => undefined),
    subscribeDisconnect: () => Promise.resolve(() => undefined),
    reconnect,
  } as unknown as AccountRepository;

  render(
    <CalendarAccountsProvider repository={accounts}>
      <CalendarAccessDialog
        calendar={calendar}
        access={access}
        onClose={vi.fn()}
        onCloseAutoFocus={vi.fn()}
        {...props}
      />
    </CalendarAccountsProvider>,
  );
  return { access, reconnect };
}

it("asks for the sharing permission only when it is needed", async () => {
  const { access, reconnect } = setup(false);

  fireEvent.click(await screen.findByRole("button", { name: /^Allow in browser/ }));
  await waitFor(() => expect(reconnect).toHaveBeenCalledWith("account", true));
  expect(access).not.toHaveBeenCalled();
});

it("shares by address and keeps the owner's own access fixed", async () => {
  const { access } = setup(true);

  await screen.findByText("guest@example.com");
  expect(screen.queryByRole("button", { name: /Remove access for person/ })).toBeNull();

  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: "new@example.com" },
  });
  fireEvent.click(screen.getByRole("checkbox", { name: /Email people/ }));
  fireEvent.click(screen.getByRole("button", { name: "Share" }));
  await waitFor(() =>
    expect(access).toHaveBeenLastCalledWith("team", {
      kind: "invite",
      address: "new@example.com",
      role: "reader",
      notify: false,
    }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Remove access for guest@example.com" }),
  );
  await waitFor(() =>
    expect(access).toHaveBeenLastCalledWith("team", { kind: "remove", id: "guest" }),
  );
});

it("shares only the chosen calendars and retries only those that failed", async () => {
  const others: Calendar[] = [
    calendar,
    { ...calendar, id: "plans", name: "Plans" },
    { ...calendar, id: "trips", name: "Trips" },
    { ...calendar, id: "known", name: "Known" },
    { ...calendar, id: "borrowed", name: "Borrowed", accessLevel: "writer" },
    { ...calendar, id: "local", name: "Local", source: "local", accountId: null },
  ];
  const { access } = setup(true, { others });
  const invited = () =>
    access.mock.calls.filter(([, change]) => change).map(([id]) => id as string);
  let offline = true;
  access.mockImplementation((id: string, change?: AccessChange) => {
    if (id === "plans" && change && offline) return Promise.reject(new Error("You are offline."));
    const known = { ...rules[1], id: "known", address: "New@example.com", role: "writer" };
    return Promise.resolve(id === "known" ? [known] : rules);
  });

  fireEvent.click(await screen.findByRole("button", { name: "Select all" }));
  expect(screen.queryByRole("checkbox", { name: /Borrowed|Local/ })).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: /Share Trips/ }));
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: "new@example.com" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Share 3 calendars" }));

  const retry = await screen.findByRole("button", { name: "Try 1 again" });
  expect(invited()).toEqual(["team", "plans"]);
  expect(screen.getByText("You are offline.")).toBeTruthy();
  expect(screen.getByText("Already shared: Can edit. Nothing changed.")).toBeTruthy();

  offline = false;
  await waitFor(() => expect(retry.hasAttribute("disabled")).toBe(false));
  fireEvent.click(retry);
  await waitFor(() => expect(screen.getAllByText("Shared: Can view")).toHaveLength(2));
  expect(invited()).toEqual(["team", "plans", "plans"]);
  expect(screen.queryByRole("button", { name: /again/ })).toBeNull();
});

it("only shows access where the provider does not allow changes", async () => {
  const { access } = setup(true, { calendar: { ...calendar, source: "outlook" } });

  expect(await screen.findByText("guest@example.com")).toBeTruthy();
  expect(screen.queryByLabelText("Email address")).toBeNull();
  expect(screen.queryByRole("button", { name: /Remove access/ })).toBeNull();
  expect(access).toHaveBeenCalledTimes(1);
});
