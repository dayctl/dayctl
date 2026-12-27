export const SIDEBAR_SECTIONS = ["miniCalendar", "timeline", "calendars"] as const;

export type SidebarSectionId = (typeof SIDEBAR_SECTIONS)[number];

export const SECTION_LABELS: Record<SidebarSectionId, string> = {
  miniCalendar: "Mini calendar",
  timeline: "Timeline",
  calendars: "Calendars",
};

export interface SidebarSectionPreference {
  id: SidebarSectionId;
  visible: boolean;
}

export const ALL_SIDEBAR_SECTIONS: readonly SidebarSectionPreference[] = SIDEBAR_SECTIONS.map(
  (id) => ({ id, visible: true }),
);

export const DEFAULT_SIDEBAR_SECTIONS: readonly SidebarSectionPreference[] =
  ALL_SIDEBAR_SECTIONS.map(({ id }) => ({ id, visible: id !== "timeline" }));

export function parseSidebarSections(
  value: unknown,
  defaults: readonly SidebarSectionPreference[] = DEFAULT_SIDEBAR_SECTIONS,
): readonly SidebarSectionPreference[] {
  if (!Array.isArray(value)) return defaults;

  const stored = value as unknown[];
  const parsed = new Map<SidebarSectionId, boolean>();

  for (const entry of stored) {
    if (typeof entry !== "object" || entry === null) continue;
    const { id, visible } = entry as Record<string, unknown>;
    const known = SIDEBAR_SECTIONS.find((section) => section === id);
    if (known && !parsed.has(known)) parsed.set(known, visible !== false);
  }

  for (const id of SIDEBAR_SECTIONS) {
    if (!parsed.has(id)) parsed.set(id, true);
  }

  return [...parsed].map(([id, visible]) => ({ id, visible }));
}

export function moveSidebarSection(
  sections: readonly SidebarSectionPreference[],
  id: SidebarSectionId,
  target: number,
): SidebarSectionPreference[] {
  const from = sections.findIndex((section) => section.id === id);
  const next = [...sections];

  if (from < 0 || target < 0 || target >= sections.length) return next;
  next.splice(target, 0, ...next.splice(from, 1));

  return next;
}

export function moveVisibleSidebarSection(
  sections: readonly SidebarSectionPreference[],
  id: SidebarSectionId,
  visibleTarget: number,
): SidebarSectionPreference[] {
  const target = sections.filter((section) => section.visible)[visibleTarget];

  return moveSidebarSection(sections, id, target ? sections.indexOf(target) : -1);
}
