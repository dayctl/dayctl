import type { CalendarRepository } from "../../features/calendars/calendarRepository";
import type { EventRepository } from "../../features/events/repositories/eventRepository";
import type { CreateEventInput, RecurrenceConfig } from "../../features/events/event.types";
import type { TaskTimeBlock } from "../../features/tasks/task.types";
import type { TaskRepository } from "../../features/tasks/taskRepository";
import { buildDemoTasks } from "./demoTasks";
import { buildDemoDataset, DEMO_CALENDARS } from "./demoDataset";
import type { DemoEventDraft } from "./demoDataset";

function weeklyRecurrence(weekday: number): RecurrenceConfig {
  const days = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ] as const;

  return {
    frequency: "weekly",
    interval: 1,
    weekdays: [days[weekday]],
    end: { kind: "never" },
  };
}

function toCreateInput(draft: DemoEventDraft, calendarId: string): CreateEventInput {
  return draft.allDay
    ? {
        calendarId,
        title: draft.title,
        allDay: true,
        startsAt: draft.startsAt,
        endsAt: draft.endsAt,
      }
    : { calendarId, title: draft.title, startsAt: draft.startsAt, endsAt: draft.endsAt };
}

function overlapsBlock(draft: DemoEventDraft, blocks: readonly TaskTimeBlock[] = []): boolean {
  return (
    !draft.allDay &&
    blocks.some((block) => block.startsAt < draft.endsAt && block.endsAt > draft.startsAt)
  );
}

export async function seedDemoData(
  eventRepository: EventRepository,
  calendarRepository: CalendarRepository,
  taskRepository: TaskRepository,
  referenceDate: Date,
) {
  const calendarIds = new Map<string, string>();
  const tasks = buildDemoTasks(referenceDate);
  await taskRepository.change(tasks);
  const existing = await calendarRepository.list();
  const defaultCalendar = existing.find((calendar) => calendar.isDefault);
  const [first, ...rest] = DEMO_CALENDARS;

  if (defaultCalendar) {
    const renamed = await calendarRepository.updateLocal({
      id: defaultCalendar.id,
      name: first.name,
      color: first.color,
    });
    calendarIds.set(first.name, renamed.id);
  } else {
    const calendar = await calendarRepository.createLocal(first.name, first.color);
    calendarIds.set(first.name, calendar.id);
  }

  for (const definition of rest) {
    const calendar = await calendarRepository.createLocal(definition.name, definition.color);
    calendarIds.set(definition.name, calendar.id);
  }

  const dataset = buildDemoDataset(referenceDate);

  for (const draft of dataset.events) {
    const calendarId = calendarIds.get(draft.calendar);
    if (!calendarId || overlapsBlock(draft, tasks.blocks)) continue;
    await eventRepository.create(toCreateInput(draft, calendarId));
  }

  if (!eventRepository.createSeries) return;

  for (const series of dataset.series) {
    const calendarId = calendarIds.get(series.calendar);
    if (!calendarId) continue;

    const day = new Date(referenceDate);
    const [hour, minute] = series.start.split(":").map(Number);
    day.setHours(hour, minute, 0, 0);
    const [endHour, endMinute] = series.end.split(":").map(Number);
    const end = new Date(day);
    end.setHours(endHour, endMinute, 0, 0);

    await eventRepository.createSeries({
      event: {
        calendarId,
        title: series.title,
        startsAt: day.toISOString(),
        endsAt: end.toISOString(),
      },
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      recurrence: weeklyRecurrence(series.weekday),
    });
  }
}
