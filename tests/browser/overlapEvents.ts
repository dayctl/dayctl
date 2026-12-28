export interface FixtureEvent {
  id: string;
  title: string;
  day: string;
  start: string;
  end: string;
  repeats?: boolean;
}

export interface FixtureReminder {
  id: string;
  eventId: string;
  title: string;
  start: string;
}

export const event = (id: string, title: string, day: string, start: string, end: string) => ({
  id,
  title,
  day: `2026-01-${day}`,
  start,
  end,
});

export const OVERLAP_WEEK: FixtureEvent[] = [
  event("partial-a", "Design review", "05", "09:00", "11:00"),
  event("partial-b", "Customer call", "05", "10:00", "12:00"),
  ...["Planning", "Interview", "Budget", "Support", "Writing"].map((title, index) => ({
    ...event(`same-${index}`, title, "06", "09:00", "10:30"),
    repeats: index === 4,
  })),
  event("outer", "Workshop", "07", "09:00", "13:00"),
  event("inner", "Coffee", "07", "10:00", "11:30"),
  event("innermost", "Photos", "07", "10:30", "11:00"),
  event("chain-a", "Research", "07", "13:30", "15:00"),
  event("chain-b", "Sync", "07", "14:30", "16:00"),
  event("chain-c", "Retro", "07", "15:30", "17:00"),
  event("alone", "Lunch", "08", "12:00", "13:00"),
];
