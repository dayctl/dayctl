import { isTauri } from "@tauri-apps/api/core";
import { lazy, Suspense } from "react";
import type { ReactNode } from "react";

import { PreferencesProvider, usePreferences } from "./preferences/PreferencesProvider";
import { PrimaryActionHintContext } from "../design-system/components";
import { useWindowRestoreSync } from "./window/useWindowRestoreSync";
import { SettingsAppearance } from "../features/settings/components/SettingsAppearance/SettingsAppearance";
import { CalendarScreen } from "../features/calendar/CalendarScreen";
import { ApplicationInfoScreen } from "../features/application-info/ApplicationInfoScreen";
import { createMemoryEventRepository } from "../features/events/repositories/memoryEventRepository";
import { tauriEventRepository } from "../platform/tauri/tauriEventRepository";
import { createMemoryCalendarRepository } from "../features/calendars/memoryCalendarRepository";
import { tauriCalendarRepository } from "../platform/tauri/tauriCalendarRepository";
import { tauriAccountRepository } from "../platform/tauri/tauriAccountRepository";
import { CalendarAccountsProvider } from "../features/accounts/hooks/CalendarAccountsProvider";
import { tauriConflictRepository } from "../platform/tauri/tauriConflictRepository";

import { UpdateProvider } from "./updates/updateProvider";
import { UpdateSnackbar } from "../features/updates/UpdateSnackbar";

import "../design-system/global.css";

const ComponentShowcase = import.meta.env.DEV
  ? lazy(() =>
      import("../design-system/showcase/ComponentShowcase").then((module) => ({
        default: module.ComponentShowcase,
      })),
    )
  : null;

const eventRepository =
  import.meta.env.DEV && !isTauri() ? createMemoryEventRepository() : tauriEventRepository;
const calendarRepository =
  import.meta.env.DEV && !isTauri() ? createMemoryCalendarRepository() : tauriCalendarRepository;

export default function App() {
  return (
    <PreferencesProvider>
      <PrimaryActionHints>
        <UpdateProvider>
          <AppView />
          <UpdateSnackbar />
        </UpdateProvider>
      </PrimaryActionHints>
    </PreferencesProvider>
  );
}

function PrimaryActionHints({ children }: { children: ReactNode }) {
  const { shortcutHints } = usePreferences().preferences;

  return <PrimaryActionHintContext value={shortcutHints}>{children}</PrimaryActionHintContext>;
}

function AppView() {
  useWindowRestoreSync();

  if (import.meta.env.DEV) {
    const preview = new URLSearchParams(window.location.search).get("preview");

    if (preview === "components" && ComponentShowcase) {
      return (
        <Suspense fallback={<p role="status">Loading components...</p>}>
          <ComponentShowcase appearance={<SettingsAppearance />} />
        </Suspense>
      );
    }

    if (preview === "app-info") {
      return <ApplicationInfoScreen />;
    }
  }

  return (
    <CalendarAccountsProvider repository={tauriAccountRepository}>
      <CalendarScreen
        repository={eventRepository}
        calendarRepository={calendarRepository}
        conflictRepository={tauriConflictRepository}
      />
    </CalendarAccountsProvider>
  );
}
