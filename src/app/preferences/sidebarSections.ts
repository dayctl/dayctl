import type { WorkspaceId } from "../workspace/workspace.types";

export const CALENDAR_SECTIONS = ["miniCalendar", "timeline", "calendars", "tasks"] as const;
export const TASK_SECTIONS = ["views", "lists", "tags"] as const;

export type CalendarSectionId = (typeof CALENDAR_SECTIONS)[number];
export type TaskSectionId = (typeof TASK_SECTIONS)[number];
export type SidebarSectionId = CalendarSectionId | TaskSectionId;

export const SECTION_LABELS: Record<SidebarSectionId, string> = {
  miniCalendar: "Mini calendar",
  timeline: "Timeline",
  calendars: "Calendars",
  tasks: "Tasks",
  views: "Views",
  lists: "Lists",
  tags: "Tags",
};

export interface SidebarSectionPreference<Id extends SidebarSectionId = SidebarSectionId> {
  id: Id;
  visible: boolean;
}

function showAll<Id extends SidebarSectionId>(
  ids: readonly Id[],
): readonly SidebarSectionPreference<Id>[] {
  return ids.map((id) => ({ id, visible: true }));
}

export const ALL_SIDEBAR_SECTIONS = showAll(CALENDAR_SECTIONS);
export const ALL_TASK_SECTIONS = showAll(TASK_SECTIONS);
export const DEFAULT_SIDEBAR_SECTIONS: readonly SidebarSectionPreference<CalendarSectionId>[] =
  ALL_SIDEBAR_SECTIONS.map(({ id }) => ({ id, visible: id !== "timeline" }));

export const WORKSPACE_SECTIONS = {
  calendar: { preference: "sidebarSections", all: ALL_SIDEBAR_SECTIONS },
  tasks: { preference: "taskSidebarSections", all: ALL_TASK_SECTIONS },
} as const satisfies Record<WorkspaceId, unknown>;

export function parseSections<Id extends SidebarSectionId>(
  ids: readonly Id[],
  value: unknown,
  defaults: readonly SidebarSectionPreference<Id>[],
): readonly SidebarSectionPreference<Id>[] {
  if (!Array.isArray(value)) return defaults;

  const stored = value as unknown[];
  const parsed = new Map<Id, boolean>();

  for (const entry of stored) {
    if (typeof entry !== "object" || entry === null) continue;
    const { id, visible } = entry as Record<string, unknown>;
    const known = ids.find((section) => section === id);
    if (known && !parsed.has(known)) parsed.set(known, visible !== false);
  }

  for (const id of ids) {
    if (!parsed.has(id)) parsed.set(id, true);
  }

  return [...parsed].map(([id, visible]) => ({ id, visible }));
}

export function parseSidebarSections(value: unknown, defaults = DEFAULT_SIDEBAR_SECTIONS) {
  return parseSections(CALENDAR_SECTIONS, value, defaults);
}

export function moveItem<Item>(items: readonly Item[], from: number, target: number): Item[] {
  const next = [...items];

  if (from < 0 || target < 0 || target >= items.length) return next;
  next.splice(target, 0, ...next.splice(from, 1));

  return next;
}

export function moveVisibleSection(
  sections: readonly SidebarSectionPreference[],
  id: SidebarSectionId,
  visibleTarget: number,
): SidebarSectionPreference[] {
  const target = sections.filter((section) => section.visible)[visibleTarget];

  return moveItem(
    sections,
    sections.findIndex((section) => section.id === id),
    target ? sections.indexOf(target) : -1,
  );
}
