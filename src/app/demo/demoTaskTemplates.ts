import type { Task, TaskList } from "../../features/tasks/task.types";

type DemoBlock = readonly [day: number, start: string, minutes: number];

interface DemoTask extends Partial<Omit<Task, "dueDate" | "scheduledDate">> {
  title: string;
  list?: string;
  due?: number;
  day?: number;
  done?: number;
  blocks?: readonly DemoBlock[];
  subtasks?: readonly { title: string; done?: boolean }[];
}

export const DEMO_LISTS: readonly TaskList[] = [
  { id: "work", name: "Work", color: "#3b82f6", icon: "briefcase", position: 1024 },
  { id: "personal", name: "Personal", color: "#10b981", icon: "house", position: 2048 },
  { id: "dayctl", name: "dayctl", color: "#8b5cf6", icon: "code", position: 3072 },
];

const REVIEW_NOTES = `Compare against the **last two quarters** and keep it to one page.

- Revenue and retention
- Hiring plan
- Open risks

Template: https://example.com/quarterly-review`;

const RELEASE_NOTES = `## Before tagging

1. Run the full check
2. Read the changelog once more
3. Try the update from the previous version

> Do not publish on a Friday.

Build with \`pnpm tauri build\`.`;

const TRIP_NOTES = `Train leaves at **08:12** from platform 4.

- Tickets are in the wallet
- Ask about late check-in`;

const INBOX: readonly DemoTask[] = [
  { title: "Ask about the parking permit" },
  { title: "Look into noise cancelling for the office", tags: ["ideas"] },
  { title: "Reply to Robin about the workshop photos", tags: ["email"] },
];

const WORK: readonly DemoTask[] = [
  {
    title: "Prepare quarterly review",
    priority: 3,
    due: 1,
    day: 0,
    estimateMinutes: 90,
    notes: REVIEW_NOTES,
    tags: ["focus"],
    blocks: [
      [0, "14:00", 90],
      [1, "10:00", 60],
    ],
    subtasks: [
      { title: "Collect numbers", done: true },
      { title: "Draft the summary" },
      { title: "Ask Sam for a review" },
    ],
  },
  { title: "Send the signed contract", priority: 2, due: -1, tags: ["email"] },
  { title: "Approve the travel budget", due: -3, estimateMinutes: 15 },
  { title: "Review the onboarding guide", day: 0, estimateMinutes: 45, blocks: [[0, "11:15", 45]] },
  { title: "Reply to the venue", day: 0, estimateMinutes: 15, tags: ["calls"] },
  {
    title: "Write interview questions",
    estimateMinutes: 60,
    blocks: [[2, "09:30", 60]],
    tags: ["focus"],
  },
  { title: "Plan the team offsite", day: 3, estimateMinutes: 45, notes: TRIP_NOTES },
  { title: "Share the roadmap with support", due: 4, priority: 1 },
  { title: "Clean up shared folders" },
  { title: "Research a new meeting format", someday: true },
  { title: "Order new business cards", done: 1 },
  { title: "Confirm the training dates", done: 1 },
];

const PERSONAL: readonly DemoTask[] = [
  { title: "Water the plants", day: 0 },
  { title: "Book a dentist appointment", due: 0, priority: 1, tags: ["calls"] },
  { title: "Renew the library card", due: 5 },
  { title: "Pick up the framed print", day: 1 },
  { title: "Fix the kitchen shelf", estimateMinutes: 30 },
  { title: "Choose a paint color for the hallway", tags: ["ideas"] },
  { title: "Learn to bake sourdough", someday: true },
  { title: "Return the borrowed drill", done: 2 },
];

const DAYCTL: readonly DemoTask[] = [
  {
    title: "Prepare the next release",
    priority: 2,
    due: 6,
    day: 2,
    estimateMinutes: 120,
    notes: RELEASE_NOTES,
    blocks: [
      [2, "14:00", 90],
      [3, "10:00", 60],
      [5, "09:00", 60],
    ],
    subtasks: [
      { title: "Update the changelog", done: true },
      { title: "Check every theme", done: true },
      { title: "Test the upgrade on a copy", done: false },
      { title: "Write the announcement" },
    ],
  },
  {
    title: "Answer open questions on the forum",
    day: 0,
    estimateMinutes: 30,
    blocks: [[0, "17:00", 30]],
  },
  { title: "Reproduce the scrolling report", priority: 3, tags: ["bug"], estimateMinutes: 60 },
  { title: "Record a short keyboard demo", day: 8 },
  { title: "Sketch a printable week", someday: true, tags: ["ideas"] },
  { title: "Fix the misaligned day header", done: 3, tags: ["bug"] },
];

const inList = (list: string, tasks: readonly DemoTask[]) =>
  tasks.map((task) => ({ ...task, list }));

export const DEMO_TASKS: readonly DemoTask[] = [
  ...INBOX,
  ...inList("work", WORK),
  ...inList("personal", PERSONAL),
  ...inList("dayctl", DAYCTL),
];
