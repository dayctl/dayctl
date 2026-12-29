import { isTauri } from "@tauri-apps/api/core";
import { lazy, Suspense } from "react";

import { ApplicationProviders } from "./ApplicationProviders";
import { useWindowRestoreSync } from "./window/useWindowRestoreSync";
import { SettingsAppearance } from "../features/settings/components/SettingsAppearance/SettingsAppearance";
import { WorkspaceRoot } from "./workspace/WorkspaceRoot";
import { ApplicationInfoScreen } from "../features/application-info/ApplicationInfoScreen";
import { createMemoryEventRepository } from "../features/events/repositories/memoryEventRepository";
import { tauriEventRepository } from "../platform/tauri/tauriEventRepository";
import { createMemoryCalendarRepository } from "../features/calendars/memoryCalendarRepository";
import { tauriCalendarRepository } from "../platform/tauri/tauriCalendarRepository";
import { createMemoryTaskRepository } from "../features/tasks/memoryTaskRepository";
import { createTaskStore } from "../features/tasks/store/taskStore";
import { tauriTaskRepository } from "../platform/tauri/tauriTaskRepository";
import { seedDemoData } from "./demo/seedDemoData";
import { calendarDateToLocalDate, getToday } from "../shared/calendarDate";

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
    <ApplicationProviders>
      <AppView />
    </ApplicationProviders>
  );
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
      <WorkspaceRoot
        eventRepository={eventRepository}
        calendarRepository={calendarRepository}
        taskStore={taskStore}
        ready={demoReady}
      />
    </Suspense>
  );
}
