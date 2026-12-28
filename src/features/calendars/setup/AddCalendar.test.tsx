import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { CalendarAccountsController } from "../../accounts/account.types";
import { createMemoryCalendarRepository } from "../memoryCalendarRepository";
import { AddCalendarChoice } from "./AddCalendarChoice";
import { AddCalendarSelection } from "./AddCalendarSelection";
import { AddCalendarServer } from "./AddCalendarServer";
import { AddCalendarSubscription } from "./AddCalendarSubscription";
import { getSetupServices } from "./calendarServices";

afterEach(cleanup);

function setupServer(connected: boolean, operationError: string | null = null) {
  const connectCalDav = vi.fn().mockResolvedValue(connected);
  const onClose = vi.fn();

  render(
    <AddCalendarServer
      accounts={{ connectCalDav, operationError }}
      preset="caldav"
      initial={{ url: "https://dav.example.com", username: "person" }}
      onBusyChange={vi.fn()}
      onClose={onClose}
    />,
  );
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "app-password" } });
  fireEvent.click(screen.getByRole("button", { name: /^Connect/ }));
  return { connectCalDav, onClose };
}

it("submits the login and closes once connected", async () => {
  const { connectCalDav, onClose } = setupServer(true);

  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(connectCalDav).toHaveBeenCalledWith({
    url: "https://dav.example.com",
    username: "person",
    password: "app-password",
  });
  expect(screen.getByLabelText("Password").getAttribute("type")).toBe("password");
  expect(screen.getByLabelText<HTMLInputElement>("User name").readOnly).toBe(true);
});

it("stays open and explains a failure", async () => {
  const { onClose } = setupServer(false, "The server rejected the user name or password.");

  expect((await screen.findByRole("alert")).textContent).toContain("rejected");
  expect(onClose).not.toHaveBeenCalled();
});

it("asks before it connects to a private network, and again for another address", async () => {
  const subscribe = vi.fn().mockResolvedValue("privateNetwork");
  const onClose = vi.fn();

  render(
    <AddCalendarSubscription
      accounts={{ subscribe, operationError: null }}
      onBusyChange={vi.fn()}
      onClose={onClose}
    />,
  );
  const address = screen.getByLabelText("Calendar address");
  fireEvent.change(address, { target: { value: "https://nas.local/a.ics" } });
  fireEvent.click(screen.getByRole("button", { name: /^Subscribe/ }));
  expect((await screen.findByRole("alert")).textContent).toContain("private network");
  expect(subscribe).toHaveBeenLastCalledWith("https://nas.local/a.ics", false);

  fireEvent.change(address, { target: { value: "https://other.local/a.ics" } });
  fireEvent.click(screen.getByRole("button", { name: /^Subscribe/ }));
  await screen.findByRole("alert");
  expect(subscribe).toHaveBeenLastCalledWith("https://other.local/a.ics", false);

  subscribe.mockResolvedValue("subscribed");
  fireEvent.click(screen.getByRole("button", { name: /^Allow and subscribe/ }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(subscribe).toHaveBeenLastCalledWith("https://other.local/a.ics", true);
});

it("moves through the sources with the arrow keys", () => {
  const onChoose = vi.fn();
  render(
    <AddCalendarChoice
      services={getSetupServices([
        {
          provider: "ics",
          availability: { available: true, reason: null },
        } as CalendarAccountsController["providers"][number],
      ])}
      loading={false}
      disabled={false}
      onChoose={onChoose}
    />,
  );
  const [subscription, local] = screen.getAllByRole("button");

  subscription.focus();
  fireEvent.keyDown(subscription, { key: "ArrowDown" });
  expect(document.activeElement).toBe(local);
  fireEvent.keyDown(local, { key: "ArrowDown" });
  expect(document.activeElement).toBe(subscription);
  fireEvent.click(local);
  expect(onChoose).toHaveBeenCalledWith("local");
});

it("groups accounts apart from everything that needs none", () => {
  const provider = (name: string) => ({
    provider: name,
    availability: { available: true, reason: null },
  });
  render(
    <AddCalendarChoice
      services={getSetupServices(
        ["google", "caldav", "ics"].map(provider) as CalendarAccountsController["providers"],
      )}
      loading={false}
      disabled={false}
      onChoose={vi.fn()}
    />,
  );
  const names = (list: string) =>
    within(screen.getByRole("list", { name: list }))
      .getAllByRole("button")
      .map((button) => button.lastElementChild?.textContent);

  expect(names("Connect an account")).toEqual([
    "Google Calendar",
    "iCloud",
    "Nextcloud",
    "Fastmail",
    "Radicale",
    "Other calendar server",
  ]);
  expect(names("Add without an account")).toEqual([
    "Subscribe to a calendarRead-only",
    "New local calendar",
  ]);
});

it("lets the person choose which calendars of a new account to show", async () => {
  const repository = createMemoryCalendarRepository();
  const [personal] = await repository.list();
  const found = (id: string, accountId: string) => ({
    ...personal,
    id,
    name: id,
    accountId,
    source: "caldav" as const,
  });
  const calendars = [personal, found("Work", "new"), found("Old", "known")];
  vi.spyOn(repository, "list").mockResolvedValue(calendars);
  const update = vi
    .spyOn(repository, "updatePresentation")
    .mockImplementation((change) => Promise.resolve({ ...calendars[1], ...change }));
  const onClose = vi.fn();
  const accounts = [{ id: "known" }, { id: "new" }] as CalendarAccountsController["accounts"];

  render(
    <AddCalendarSelection
      accounts={{ accounts }}
      repository={repository}
      known={["known"]}
      onClose={onClose}
    />,
  );
  const work = await screen.findByRole("checkbox", { name: "Show Work" });
  expect(screen.getAllByRole("checkbox")).toHaveLength(1);
  fireEvent.click(work);
  await waitFor(() => expect(work.getAttribute("aria-checked")).toBe("false"));
  expect(update).toHaveBeenCalledWith({ id: "Work", visible: false });
  fireEvent.click(screen.getByRole("button", { name: /^Done/ }));
  expect(onClose).toHaveBeenCalled();
});
