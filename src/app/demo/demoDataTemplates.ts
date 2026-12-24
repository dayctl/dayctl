export interface TimedTemplate {
  calendar: string;
  title: string;
  weekday: number;
  start: string;
  end: string;
  weeks?: readonly number[];
}

export const WEEKLY: readonly TimedTemplate[] = [
  { calendar: "Work", title: "Weekly planning", weekday: 1, start: "09:00", end: "09:30" },
  { calendar: "Projects", title: "Deep work", weekday: 1, start: "10:00", end: "12:00" },
  { calendar: "Health", title: "Gym session", weekday: 1, start: "18:00", end: "19:00" },
  { calendar: "Health", title: "Morning run", weekday: 2, start: "07:00", end: "07:30" },
  { calendar: "Work", title: "Product review", weekday: 2, start: "11:00", end: "12:00" },
  {
    calendar: "Social",
    title: "Coffee with Alex",
    weekday: 2,
    start: "15:00",
    end: "15:30",
    weeks: [0, 2, 4, 6],
  },
  { calendar: "Work", title: "Design workshop", weekday: 3, start: "10:00", end: "13:00" },
  { calendar: "Projects", title: "Documentation", weekday: 3, start: "14:00", end: "15:30" },
  { calendar: "Health", title: "Morning run", weekday: 4, start: "07:00", end: "07:30" },
  { calendar: "Work", title: "Architecture review", weekday: 4, start: "09:00", end: "10:30" },
  { calendar: "Personal", title: "Grocery shopping", weekday: 4, start: "17:30", end: "18:15" },
  { calendar: "Work", title: "Customer research", weekday: 5, start: "10:00", end: "11:00" },
  {
    calendar: "Projects",
    title: "Open source maintenance",
    weekday: 5,
    start: "14:00",
    end: "16:00",
  },
  {
    calendar: "Personal",
    title: "Dinner with friends",
    weekday: 5,
    start: "19:00",
    end: "21:00",
    weeks: [1, 3, 5],
  },
  { calendar: "Personal", title: "Morning coffee", weekday: 6, start: "09:00", end: "09:30" },
  {
    calendar: "Social",
    title: "Lunch with Sam",
    weekday: 6,
    start: "12:30",
    end: "13:30",
    weeks: [2, 5],
  },
  { calendar: "Health", title: "Evening walk", weekday: 0, start: "18:00", end: "18:30" },
];

export const DENSE_DAY: readonly TimedTemplate[] = [
  { calendar: "Work", title: "Release preparation", weekday: 3, start: "09:00", end: "10:00" },
  { calendar: "Work", title: "Budget review", weekday: 3, start: "09:30", end: "10:30" },
  { calendar: "Work", title: "Hiring sync", weekday: 3, start: "10:00", end: "10:45" },
  {
    calendar: "Projects",
    title: "Prototype development",
    weekday: 3,
    start: "10:30",
    end: "12:00",
  },
  { calendar: "Work", title: "Vendor call", weekday: 3, start: "11:00", end: "11:30" },
];
