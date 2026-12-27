import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";
import { PREFERENCES_STORAGE_KEY, PREFERENCES_VERSION } from "../../app/preferences/preferences";
import { UpdateContext } from "../../app/updates/updateContext";
import type { UpdateController } from "../../app/updates/updateContext";
import type { CalendarAccount } from "../accounts/account.types";
import type { AccountRepository } from "../accounts/accountRepository";
import type { ConflictRepository } from "../accounts/conflictRepository";
import { CalendarAccountsProvider } from "../accounts/hooks/CalendarAccountsProvider";
import { SettingsPanel } from "./SettingsPanel";
import type { SettingsSectionId } from "./settingsSections";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const account: CalendarAccount = {
  id: "account-one",
  provider: "google",
  email: "a.very.long.account.name.for.layout@subdomain.example.com",
  displayName: null,
  status: "connected",
  lastSyncedAt: null,
  syncError: null,
  pendingCount: 0,
  conflictCount: 2,
};

const synchronize = vi.fn(() => new Promise<never>(() => undefined));
const list = vi.fn(() => Promise.resolve([]));
const check = vi.fn(() => Promise.resolve());

const accounts: AccountRepository = {
  list: () => Promise.resolve([account]),
  setupStatus: () => Promise.resolve({ configured: true, message: "" }),
  providerInfo: () => Promise.resolve([]),
  connectGoogle: () => Promise.resolve(account),
  connectCalDav: () => Promise.resolve(account),
  reconnect: () => Promise.resolve(account),
  cancelGoogle: () => Promise.resolve(),
  disconnect: () => Promise.resolve(true),
  cancelDisconnect: () => Promise.resolve(true),
  subscribeDisconnect: () => Promise.resolve(() => undefined),
  synchronize,
  subscribe: () => Promise.resolve(() => undefined),
};

const conflicts: ConflictRepository = {
  list,
  get: () => Promise.reject(new Error("unused")),
  resolve: () => Promise.reject(new Error("unused")),
  subscribe: () => Promise.resolve(() => undefined),
};

const updates: UpdateController = {
  supported: true,
  state: { status: "idle" },
  noticeVisible: false,
  retry: () => Promise.resolve(),
  check,
  download: () => Promise.resolve(),
  install: () => Promise.resolve(false),
  retryActivation: () => Promise.resolve(false),
  registerInstallSafety: () => () => undefined,
  requestQuit: () => Promise.resolve(),
  dismiss: () => undefined,
};

function Harness({ initial }: { initial: SettingsSectionId }) {
  const [section, setSection] = useState(initial);
  const [detailOpen, setDetailOpen] = useState(false);

  return (
    <SettingsPanel
      section={section}
      detailOpen={detailOpen}
      conflictRepository={conflicts}
      onSectionChange={setSection}
      onDetailOpenChange={setDetailOpen}
      onBack={() => undefined}
    />
  );
}

function setup(initial: SettingsSectionId) {
  render(
    <PreferencesProvider>
      <UpdateContext value={updates}>
        <CalendarAccountsProvider repository={accounts}>
          <Harness initial={initial} />
        </CalendarAccountsProvider>
      </UpdateContext>
    </PreferencesProvider>,
  );
}

const showAdvanced = () =>
  localStorage.setItem(
    PREFERENCES_STORAGE_KEY,
    JSON.stringify({ version: PREFERENCES_VERSION, advancedSettings: true }),
  );
const sectionNames = () =>
  within(screen.getByRole("navigation", { name: "Settings sections" }))
    .getAllByRole("button")
    .map((button) => button.textContent);

it("reveals advanced sections and options with one switch", () => {
  setup("general");
  expect(sectionNames()).toEqual([
    "General",
    "Accounts",
    "Calendar",
    "Appearance",
    "Keyboard",
    "About",
  ]);

  fireEvent.click(screen.getByRole("button", { name: "Appearance" }));
  expect(screen.queryByRole("region", { name: "Themes" })).toBeNull();
  expect(screen.queryByLabelText("Custom accent color")).toBeNull();

  fireEvent.click(screen.getByRole("switch", { name: "Advanced settings" }));
  expect(screen.getByRole("region", { name: "Themes" })).toBeTruthy();
  expect(screen.getByLabelText("Custom accent color")).toBeTruthy();
  expect(sectionNames()).toContain("Workspace");

  fireEvent.click(screen.getByRole("button", { name: "Workspace" }));
  fireEvent.click(screen.getByRole("switch", { name: "Advanced settings" }));
  expect(screen.getByRole("heading", { level: 3, name: "General" })).toBeTruthy();
});

it("offers to reveal an advanced search result", () => {
  setup("general");
  const search = () => screen.getByRole("searchbox", { name: "Search settings" });
  const open = () => {
    fireEvent.change(search(), { target: { value: "corner radius" } });
    fireEvent.click(screen.getByRole("button", { name: /Corner radius.*Advanced/ }));
  };

  open();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.getByRole("heading", { level: 3, name: "General" })).toBeTruthy();

  open();
  fireEvent.click(screen.getByRole("button", { name: "Show advanced settings" }));
  expect(screen.getByRole("heading", { level: 3, name: "Appearance" })).toBeTruthy();
  expect(document.activeElement?.closest("#settings-appearance-radius")).toBeTruthy();
  expect(sectionNames()).toContain("Workspace");
});

it("manages accounts and returns from conflict review to Accounts", async () => {
  setup("accounts");

  fireEvent.click(await screen.findByRole("button", { name: "Sync now" }));
  expect(synchronize).toHaveBeenCalledWith("account-one");

  fireEvent.click(screen.getByRole("button", { name: "Review conflicts (2)" }));
  expect(await screen.findByRole("region", { name: "Synchronization issues" })).toBeTruthy();
  expect(list).toHaveBeenCalledWith("account-one");

  fireEvent.click(screen.getByRole("button", { name: "General" }));
  expect(screen.queryByRole("region", { name: "Synchronization issues" })).toBeNull();
  expect(screen.getByRole("heading", { level: 3, name: "General" })).toBeTruthy();
});

it("offers update controls where updates are supported", () => {
  setup("general");

  fireEvent.click(screen.getByRole("button", { name: "About" }));
  fireEvent.click(screen.getByRole("button", { name: "Check for updates" }));

  expect(check).toHaveBeenCalled();
  expect(screen.getByRole("switch", { name: "Automatic patch updates" })).toBeTruthy();
});

it("shows keyboard preferences and shortcuts in the same section", () => {
  setup("keyboard");

  expect(screen.getByRole("region", { name: "Keybindings" })).toBeTruthy();
  expect(screen.getByText("Other shortcuts")).toBeTruthy();
});

it("searches setting aliases and opens the matching control", () => {
  showAdvanced();
  setup("general");
  const search = screen.getByRole<HTMLInputElement>("searchbox", { name: "Search settings" });

  fireEvent.change(search, { target: { value: "jetbrains mono" } });
  expect(screen.getByRole("status").textContent).toContain("2 results");
  fireEvent.keyDown(search, { key: "Enter", isComposing: true });
  expect(screen.getByRole("heading", { level: 3, name: "General" })).toBeTruthy();
  expect(search.value).toBe("jetbrains mono");
  const result = screen.getByRole("button", { name: /Interface font(?! size).*Appearance/ });
  fireEvent.click(result);

  expect(screen.getByRole<HTMLInputElement>("searchbox", { name: "Search settings" }).value).toBe(
    "",
  );
  expect(screen.getByRole("heading", { level: 3, name: "Appearance" })).toBeTruthy();
  expect(document.activeElement?.closest("#settings-appearance-font-family")).toBeTruthy();
  expect(
    document
      .getElementById("settings-appearance-font-family")
      ?.classList.contains("settings-search-target"),
  ).toBe(true);
});

it("supports keyboard result navigation and a concise empty state", () => {
  localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({ version: 1 }));
  setup("general");
  const search = screen.getByRole<HTMLInputElement>("searchbox", { name: "Search settings" });

  fireEvent.change(search, { target: { value: ":today" } });
  fireEvent.keyDown(search, { key: "ArrowDown" });
  const result = document.activeElement as HTMLButtonElement;
  expect(result.textContent).toContain("Go to today");
  fireEvent.keyDown(result, { key: "Enter" });
  expect(screen.getByRole("heading", { level: 3, name: "Keyboard" })).toBeTruthy();
  expect(screen.getByText("Other shortcuts")).toBeTruthy();

  fireEvent.change(screen.getByRole("searchbox", { name: "Search settings" }), {
    target: { value: "no-such-setting" },
  });
  expect(screen.getByText("No matching settings")).toBeTruthy();
  fireEvent.keyDown(screen.getByRole("searchbox", { name: "Search settings" }), { key: "Escape" });
  expect(screen.getByRole<HTMLInputElement>("searchbox", { name: "Search settings" }).value).toBe(
    "",
  );
});

it("keeps the navigation and its indicator mounted across sections and searches", () => {
  setup("general");
  const navigation = screen.getByRole("navigation", { name: "Settings sections" });
  const indicator = navigation.querySelector(".ds-navigation-indicator");
  const search = screen.getByLabelText("Search settings");

  fireEvent.click(screen.getByRole("button", { name: "Appearance" }));
  fireEvent.change(search, { target: { value: "time" } });
  fireEvent.change(search, { target: { value: "" } });

  expect(screen.getByRole("navigation", { name: "Settings sections" })).toBe(navigation);
  expect(navigation.querySelector(".ds-navigation-indicator")).toBe(indicator);
});
