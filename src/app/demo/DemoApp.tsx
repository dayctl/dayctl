import { Suspense, useEffect } from "react";

import { createMemoryCalendarRepository } from "../../features/calendars/memoryCalendarRepository";
import { createMemoryEventRepository } from "../../features/events/repositories/memoryEventRepository";
import { createMemoryTaskRepository } from "../../features/tasks/memoryTaskRepository";
import { createTaskStore } from "../../features/tasks/store/taskStore";
import { getToday } from "../../shared/calendarDate";
import { ApplicationProviders } from "../ApplicationProviders";
import { WorkspaceRoot } from "../workspace/WorkspaceRoot";
import { postToHost } from "./demoMessages";
import { seedDemoData } from "./seedDemoData";
import { useDemoAppearance } from "./useDemoAppearance";

const eventRepository = createMemoryEventRepository();
const calendarRepository = createMemoryCalendarRepository();
const taskRepository = createMemoryTaskRepository();
const taskStore = createTaskStore(taskRepository);
const ready = seedDemoData(eventRepository, calendarRepository, taskRepository, getToday());

export function DemoApp() {
  return (
    <ApplicationProviders>
      <Suspense fallback={null}>
        <WorkspaceRoot
          eventRepository={eventRepository}
          calendarRepository={calendarRepository}
          taskStore={taskStore}
          ready={ready}
        />
        <DemoHostLink />
      </Suspense>
    </ApplicationProviders>
  );
}

function DemoHostLink() {
  useDemoAppearance();

  useEffect(() => postToHost({ type: "dayctl-demo:ready" }), []);

  return null;
}
