import { render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { vi } from "vitest";
import { PreferencesProvider } from "../../app/preferences/PreferencesProvider";

import { UpdateContext } from "../../app/updates/updateContext";
import type { UpdateController } from "../../app/updates/updateContext";
import type { CalendarAccount } from "../accounts/account.types";
import type { AccountRepository } from "../accounts/accountRepository";
import type { ConflictRepository } from "../accounts/conflictRepository";
import { CalendarAccountsProvider } from "../accounts/hooks/CalendarAccountsProvider";
import { SettingsPanel } from "./SettingsPanel";
import type { SettingsSectionId } from "./settingsSections";

export const account: CalendarAccount = {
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

export const synchronize = vi.fn(() => new Promise<never>(() => undefined));
export const list = vi.fn(() => Promise.resolve([]));
export const check = vi.fn(() => Promise.resolve());

export const accounts: AccountRepository = {
  list: () => Promise.resolve([account]),
  setupStatus: () => Promise.resolve({ configured: true, message: "" }),
  providerInfo: () => Promise.resolve([]),
  connectGoogle: () => Promise.resolve(account),
  connectCalDav: () => Promise.resolve(account),
  connectOutlook: () => Promise.resolve(account),
  subscribeCalendar: () => Promise.resolve(account),
  reconnect: () => Promise.resolve(account),
  cancelGoogle: () => Promise.resolve(),
  disconnect: () => Promise.resolve(true),
  cancelDisconnect: () => Promise.resolve(true),
  subscribeDisconnect: () => Promise.resolve(() => undefined),
  synchronize,
  subscribe: () => Promise.resolve(() => undefined),
};

export const conflicts: ConflictRepository = {
  list,
  get: () => Promise.reject(new Error("unused")),
  resolve: () => Promise.reject(new Error("unused")),
  subscribe: () => Promise.resolve(() => undefined),
};

export const updates: UpdateController = {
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

export function Harness({ initial }: { initial: SettingsSectionId }) {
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

export function setup(initial: SettingsSectionId) {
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

export const sectionNames = () =>
  within(screen.getByRole("navigation", { name: "Settings sections" }))
    .getAllByRole("button")
    .map((button) => button.textContent);
