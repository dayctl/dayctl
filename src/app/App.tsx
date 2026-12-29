import { isTauri } from "@tauri-apps/api/core";
import { lazy, Suspense, use } from "react";
import type { ReactNode } from "react";

import { PreferencesProvider, usePreferences } from "./preferences/PreferencesProvider";
import { PrimaryActionHintContext } from "../design-system/components";
import { ConfigurationNotice } from "./configuration/ConfigurationNotice";
import { useWindowRestoreSync } from "./window/useWindowRestoreSync";
import { SettingsAppearance } from "../features/settings/components/SettingsAppearance/SettingsAppearance";
import { WorkspaceScreen } from "./workspace/WorkspaceScreen";
import { ApplicationInfoScreen } from "../features/application-info/ApplicationInfoScreen";
import { createMemoryEventRepository } from "../features/events/repositories/memoryEventRepository";
import { tauriEventRepository } from "../platform/tauri/tauriEventRepository";
import { createMemoryCalendarRepository } from "../features/calendars/memoryCalendarRepository";
import { tauriCalendarRepository } from "../platform/tauri/tauriCalendarRepository";
import { tauriAccountRepository } from "../platform/tauri/tauriAccountRepository";
import { CalendarAccountsProvider } from "../features/accounts/hooks/CalendarAccountsProvider";
import { CalendarSetupProvider } from "../features/calendars/setup/CalendarSetupProvider";
import { tauriTransferRepository } from "../platform/tauri/tauriTransferRepository";
import { tauriConflictRepository } from "../platform/tauri/tauriConflictRepository";
import { createMemoryTaskRepository } from "../features/tasks/memoryTaskRepository";
import { createTaskStore } from "../features/tasks/store/taskStore";
import { tauriTaskRepository } from "../platform/tauri/tauriTaskRepository";
import { seedDemoData } from "./demo/seedDemoData";
import { calendarDateToLocalDate, getToday } from "../shared/calendarDate";

import { UpdateProvider } from "./updates/updateProvider";
import { ReminderProvider } from "../features/reminders/ReminderProvider";
import { UpdateSnackbar } from "../features/updates/UpdateSnackbar";

import "../design-system/global.css";

const ComponentShowcase = import.meta.env.DEV
  ? lazy(() =>
      import("../design-system/showcase/ComponentShowcase").then((module) => ({
        default: module.ComponentShowcase,
      })),
    )
  : null;

const isDevBrowser = import.meta.env.DEV && !isTauri();
const eventRepository = isDevBrowser ? createMemoryEventRepository() : tauriEventRepository;
const calendarRepository = isDevBrowser
  ? createMemoryCalendarRepository()
  : tauriCalendarRepository;
const taskRepository = isDevBrowser ? createMemoryTaskRepository() : tauriTaskRepository;
const taskStore = createTaskStore(taskRepository);

const demoParams = isDevBrowser ? new URLSearchParams(window.location.search) : null;
const demoReady =
  demoParams?.get("demo") === "1"
    ? seedDemoData(
        eventRepository,
        calendarRepository,
        taskRepository,
        demoParams.get("demoDate")
          ? calendarDateToLocalDate(demoParams.get("demoDate")!)
          : getToday(),
      )
    : null;

export default function App() {
  return (
    <PreferencesProvider>
      <PrimaryActionHints>
        <UpdateProvider>
          <ReminderProvider>
            <AppView />
          </ReminderProvider>
          <UpdateSnackbar />
          <ConfigurationNotice />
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
    <Suspense fallback={null}>
      <WorkspaceWithDemoSeed />
    </Suspense>
  );
}

function WorkspaceWithDemoSeed() {
  if (demoReady) use(demoReady);

  return (
    <CalendarAccountsProvider repository={tauriAccountRepository}>
      <CalendarSetupProvider
        calendarRepository={calendarRepository}
        transferRepository={tauriTransferRepository}
      >
        <WorkspaceScreen
          repository={eventRepository}
          calendarRepository={calendarRepository}
          conflictRepository={tauriConflictRepository}
          taskStore={taskStore}
        />
      </CalendarSetupProvider>
    </CalendarAccountsProvider>
  );
}
