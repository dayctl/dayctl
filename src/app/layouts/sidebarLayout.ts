export const SIDEBAR_STORAGE_KEY = "dayctl.sidebar.v1";

export const SIDEBAR_WIDTH = {
  default: 248,
  min: 224,
  max: 340,
  step: 16,
} as const;

export type SidebarSection = "miniCalendar" | "timeline" | "calendars";

export interface SidebarLayoutState {
  collapsed: boolean;
  width: number;
  sections: Record<SidebarSection, boolean>;
  collapsedCalendarGroups: string[];
}

export const DEFAULT_SIDEBAR_LAYOUT: SidebarLayoutState = {
  collapsed: false,
  width: SIDEBAR_WIDTH.default,
  sections: {
    miniCalendar: true,
    timeline: true,
    calendars: true,
  },
  collapsedCalendarGroups: [],
};

export function clampSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) {
    return SIDEBAR_WIDTH.default;
  }

  return Math.round(Math.max(SIDEBAR_WIDTH.min, Math.min(SIDEBAR_WIDTH.max, width)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseCollapsedCalendarGroups(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return [
    ...new Set(
      value.filter(
        (id): id is string => typeof id === "string" && id.length > 0 && id.length <= 128,
      ),
    ),
  ].slice(0, 256);
}

export function parseSidebarLayout(value: unknown): SidebarLayoutState {
  const data = isRecord(value) ? value : {};
  const sections = isRecord(data.sections) ? data.sections : {};

  return {
    collapsed: data.collapsed === true,
    width: typeof data.width === "number" ? clampSidebarWidth(data.width) : SIDEBAR_WIDTH.default,
    sections: {
      miniCalendar: sections.miniCalendar !== false,
      timeline: sections.timeline !== false,
      calendars: sections.calendars !== false,
    },
    collapsedCalendarGroups: parseCollapsedCalendarGroups(data.collapsedCalendarGroups),
  };
}

export function loadSidebarLayout(): SidebarLayoutState {
  try {
    const stored = localStorage.getItem(SIDEBAR_STORAGE_KEY);

    return stored ? parseSidebarLayout(JSON.parse(stored)) : DEFAULT_SIDEBAR_LAYOUT;
  } catch {
    return DEFAULT_SIDEBAR_LAYOUT;
  }
}

export function saveSidebarLayout(layout: SidebarLayoutState): void {
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // Layout remains usable when preference storage is unavailable.
  }
}
