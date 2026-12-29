import { useEffect, useState } from "react";

import { PrimaryActionHintContext } from "../design-system/components";
import { CalendarAccountsProvider } from "../features/accounts/hooks/CalendarAccountsProvider";
import { CalendarSetupProvider } from "../features/calendars/setup/CalendarSetupProvider";
import { tauriTransferRepository } from "../platform/tauri/tauriTransferRepository";
import { tauriCalendarRepository } from "../platform/tauri/tauriCalendarRepository";
import { createScaleCommands } from "../features/calendar/utils/calendarScaleCommands";
import { SettingsPanel } from "../features/settings/SettingsPanel";
import { findSettingsSection } from "../features/settings/settingsSections";
import { tauriAccountRepository } from "../platform/tauri/tauriAccountRepository";
import { tauriConflictRepository } from "../platform/tauri/tauriConflictRepository";
import { tauriSettingsWindow } from "../platform/tauri/settingsWindow";
import { useApplicationShortcuts } from "./keyboard/useApplicationShortcuts";
import { useKeymap } from "./keyboard/useKeymap";
import { useWindowActive } from "./layouts/useWindowActive";
import { PreferencesProvider, usePreferences } from "./preferences/PreferencesProvider";
import { useRemoteUpdates } from "./updates/updateBridge";
import { UpdateContext } from "./updates/updateContext";

import "../design-system/global.css";
import "./SettingsWindow.css";

export function SettingsWindow() {
  return (
    <PreferencesProvider ownsLastView={false}>
      <SettingsWindowContent />
    </PreferencesProvider>
  );
}

function SettingsWindowContent() {
  const { preferences, update } = usePreferences();
  const scale = createScaleCommands({ preferences, update });
  const { application } = useKeymap();
  const updates = useRemoteUpdates();
  const active = useWindowActive();
  const [location, setLocation] = useState(() => ({
    section: findSettingsSection(tauriSettingsWindow.requestedSection()) ?? "general",
    revision: 0,
  }));

  useApplicationShortcuts(
    (command) => scale[command]?.execute(),
    application.filter(({ command }) => command in scale),
  );

  useEffect(
    () =>
      tauriSettingsWindow.subscribe((requested) => {
        const section = findSettingsSection(requested);

        if (section) setLocation(({ revision }) => ({ section, revision: revision + 1 }));
      }),
    [],
  );

  return (
    <PrimaryActionHintContext value={preferences.shortcutHints}>
      <UpdateContext.Provider value={updates}>
        <CalendarAccountsProvider repository={tauriAccountRepository}>
          <CalendarSetupProvider
            calendarRepository={tauriCalendarRepository}
            transferRepository={tauriTransferRepository}
          >
            <main className="settings-window text-primary" data-window-active={active}>
              <div className="settings-window__drag" data-tauri-drag-region aria-hidden="true" />
              <SettingsPanel
                section={location.section}
                navigationRevision={location.revision}
                conflictRepository={tauriConflictRepository}
                detailOpen
                onSectionChange={(section) => setLocation((current) => ({ ...current, section }))}
              />
            </main>
          </CalendarSetupProvider>
        </CalendarAccountsProvider>
      </UpdateContext.Provider>
    </PrimaryActionHintContext>
  );
}
