import { addDays, getDateKey, startOfWeek } from "../../shared/calendarDate";
import { DENSE_DAY, WEEKLY } from "./demoDataTemplates";

export interface DemoCalendarDefinition {
  name: string;
  color: string;
}

export const DEMO_CALENDARS: readonly DemoCalendarDefinition[] = [
  { name: "Work", color: "#3b82f6" },
  { name: "Projects", color: "#8b5cf6" },
  { name: "Personal", color: "#10b981" },
  { name: "Health", color: "#f59e0b" },
  { name: "Social", color: "#ec4899" },
  { name: "Holidays", color: "#64748b" },
];

function at(day: Date, time: string) {
  const [hour, minute] = time.split(":").map(Number);
  const date = new Date(day);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

export interface DemoEventDraft {
  calendar: string;
  title: string;
  allDay?: boolean;
  startsAt: string;
  endsAt: string;
}

export interface DemoSeriesDraft {
  calendar: string;
  title: string;
  weekday: number;
  start: string;
  end: string;
}

export interface DemoDataset {
  events: DemoEventDraft[];
  series: DemoSeriesDraft[];
}

const RECURRING_TITLES = new Set(["Weekly planning", "Yoga"]);

export function buildDemoDataset(referenceDate: Date, weekCount = 9): DemoDataset {
  const firstWeek = startOfWeek(referenceDate, 1);
  const events: DemoEventDraft[] = [];

  for (let week = 0; week < weekCount; week += 1) {
    const weekStart = addDays(firstWeek, week * 7);

    for (const template of WEEKLY) {
      if (template.weeks && !template.weeks.includes(week % 7)) continue;
      if (RECURRING_TITLES.has(template.title)) continue;

      const day = addDays(weekStart, template.weekday === 0 ? 6 : template.weekday - 1);
      events.push({
        calendar: template.calendar,
        title: template.title,
        startsAt: at(day, template.start),
        endsAt: at(day, template.end),
      });
    }

    if (week === 2 || week === 6) {
      const day = addDays(weekStart, DENSE_DAY[0].weekday - 1);
      for (const template of DENSE_DAY) {
        events.push({
          calendar: template.calendar,
          title: template.title,
          startsAt: at(day, template.start),
          endsAt: at(day, template.end),
        });
      }
    }

    if (week === 4) {
      const friday = addDays(weekStart, 4);
      const sunday = addDays(weekStart, 6);
      events.push({
        calendar: "Personal",
        title: "Weekend trip",
        allDay: true,
        startsAt: getDateKey(friday),
        endsAt: getDateKey(addDays(sunday, 1)),
      });
    }
  }

  events.push({
    calendar: "Holidays",
    title: "Public holiday",
    allDay: true,
    startsAt: getDateKey(addDays(firstWeek, 10)),
    endsAt: getDateKey(addDays(firstWeek, 11)),
  });

  const series: DemoSeriesDraft[] = [
    { calendar: "Work", title: "Weekly planning", weekday: 1, start: "09:00", end: "09:30" },
    { calendar: "Health", title: "Yoga", weekday: 3, start: "18:00", end: "19:00" },
  ];

  return { events, series };
}
