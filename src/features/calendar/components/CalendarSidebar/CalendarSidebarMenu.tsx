import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  RotateCcw,
} from "lucide-react";

import type { SidebarLayoutState, SidebarSection } from "../../../../app/layouts/sidebarLayout";
import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import {
  DEFAULT_SIDEBAR_SECTIONS,
  moveVisibleSidebarSection,
  SECTION_LABELS,
} from "../../../../app/preferences/sidebarSections";
import type { SidebarSectionId } from "../../../../app/preferences/sidebarSections";
import { ContextMenu } from "../../../../design-system/components";
import type { ContextMenuItem } from "../../../../design-system/components";

export interface CalendarSidebarMenuState {
  position: { x: number; y: number };
  origin: HTMLElement;
  sectionId?: SidebarSectionId;
}

export type OpenSidebarMenu = (origin: HTMLElement, sectionId?: SidebarSectionId) => void;

interface CalendarSidebarMenuProps {
  state: CalendarSidebarMenuState | null;
  expanded: SidebarLayoutState["sections"];
  onToggleSection: (section: SidebarSection) => void;
  onClose: () => void;
}

export function CalendarSidebarMenu({
  state,
  expanded,
  onToggleSection,
  onClose,
}: CalendarSidebarMenuProps) {
  const { preferences, update } = usePreferences();
  const sections = preferences.sidebarSections;
  const visible = sections.filter((section) => section.visible);

  function setVisible(id: SidebarSectionId, shown: boolean) {
    update({
      sidebarSections: sections.map((entry) =>
        entry.id === id ? { ...entry, visible: shown } : entry,
      ),
    });
  }

  function sectionItems(id: SidebarSectionId): ContextMenuItem[] {
    const index = visible.findIndex((section) => section.id === id);
    const move = (target: number) =>
      update({ sidebarSections: moveVisibleSidebarSection(sections, id, target) });

    return [
      {
        id: "collapse",
        label: expanded[id] ? "Collapse" : "Expand",
        icon: expanded[id] ? ChevronRight : ChevronDown,
        onSelect: () => onToggleSection(id),
      },
      {
        id: "up",
        label: "Move up",
        icon: ArrowUp,
        shortcut: "⌥↑",
        disabled: index <= 0,
        onSelect: () => move(index - 1),
      },
      {
        id: "down",
        label: "Move down",
        icon: ArrowDown,
        shortcut: "⌥↓",
        disabled: index < 0 || index >= visible.length - 1,
        onSelect: () => move(index + 1),
      },
      { id: "hide", label: "Hide section", icon: EyeOff, onSelect: () => setVisible(id, false) },
    ];
  }

  const hidden = sections
    .filter((section) => !section.visible)
    .map(({ id }, index) => ({
      id: `show-${id}`,
      label: `Show ${SECTION_LABELS[id]}`,
      icon: Eye,
      separatorBefore: index === 0 && state?.sectionId !== undefined,
      onSelect: () => setVisible(id, true),
    }));
  const target = state?.sectionId;
  const items: ContextMenuItem[] = [
    ...(target ? sectionItems(target) : []),
    ...hidden,
    {
      id: "reset",
      label: "Reset sidebar layout",
      icon: RotateCcw,
      separatorBefore: target !== undefined || hidden.length > 0,
      onSelect: () => {
        update({ sidebarSections: DEFAULT_SIDEBAR_SECTIONS });
        for (const { id } of DEFAULT_SIDEBAR_SECTIONS) {
          if (!expanded[id]) onToggleSection(id);
        }
      },
    },
  ];

  return (
    <ContextMenu
      open={state !== null}
      position={state?.position ?? { x: 0, y: 0 }}
      label="Sidebar sections"
      items={items}
      focusFirst={state !== null}
      returnFocus={state?.origin}
      onClose={onClose}
    />
  );
}
