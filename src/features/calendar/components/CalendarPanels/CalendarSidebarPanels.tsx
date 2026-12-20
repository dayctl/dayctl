import { useState } from "react";

import type { SidebarLayoutController } from "../../../../app/layouts/useSidebarLayout";
import { CalendarSidebar } from "../CalendarSidebar/CalendarSidebar";
import type { CalendarSidebarProps } from "../CalendarSidebar/CalendarSidebar";
import { CalendarSidebarMenu } from "../CalendarSidebar/CalendarSidebarMenu";
import type {
  CalendarSidebarMenuState,
  OpenSidebarMenu,
} from "../CalendarSidebar/CalendarSidebarMenu";
import { CalendarSidebarFooter } from "../CalendarSidebar/CalendarSidebarFooter";
import { CalendarPanelContent } from "./CalendarPanelContent";
import type { ConflictRepository } from "../../../accounts/conflictRepository";

interface CalendarSidebarPanelsProps {
  sidebar: Pick<
    SidebarLayoutController,
    | "panel"
    | "openPanel"
    | "closePanel"
    | "settingsSection"
    | "setSettingsSection"
    | "settingsDetailOpen"
    | "setSettingsDetailOpen"
    | "settingsNavigationRevision"
  >;
  calendar: CalendarSidebarProps;
  settingsShortcut: string;
  disabled: boolean;
  conflictRepository?: ConflictRepository;
}

export function CalendarSidebarPanels({
  sidebar,
  calendar,
  settingsShortcut,
  disabled,
  conflictRepository,
}: CalendarSidebarPanelsProps) {
  const [menu, setMenu] = useState<CalendarSidebarMenuState | null>(null);
  const openMenu: OpenSidebarMenu = (origin, sectionId) => {
    const { left, bottom } = origin.getBoundingClientRect();
    setMenu({ position: { x: left, y: bottom }, origin, sectionId });
  };

  return (
    <>
      <div key={sidebar.panel} className="calendar-sidebar__panel ds-enter" data-enter="forward">
        {sidebar.panel === "calendar" ? (
          <CalendarSidebar {...calendar} onOpenMenu={openMenu} />
        ) : (
          <CalendarPanelContent
            settingsSection={sidebar.settingsSection}
            settingsDetailOpen={sidebar.settingsDetailOpen}
            settingsNavigationRevision={sidebar.settingsNavigationRevision}
            onSettingsSectionChange={sidebar.setSettingsSection}
            onSettingsDetailOpenChange={sidebar.setSettingsDetailOpen}
            onBack={sidebar.closePanel}
            conflictRepository={conflictRepository}
          />
        )}
      </div>

      <CalendarSidebarFooter
        panel={sidebar.panel}
        settingsShortcut={settingsShortcut}
        disabled={disabled}
        onChange={sidebar.openPanel}
        onOpenMenu={openMenu}
      />
      <CalendarSidebarMenu
        state={menu}
        expanded={calendar.sections}
        onToggleSection={calendar.onToggleSection}
        onClose={() => setMenu(null)}
      />
    </>
  );
}
