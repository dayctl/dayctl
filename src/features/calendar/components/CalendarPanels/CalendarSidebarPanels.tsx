import type { SidebarLayoutController } from "../../../../app/layouts/useSidebarLayout";
import { CalendarSidebar } from "../CalendarSidebar/CalendarSidebar";
import type { CalendarSidebarProps } from "../CalendarSidebar/CalendarSidebar";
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
  return (
    <>
      {sidebar.panel === "calendar" ? (
        <CalendarSidebar {...calendar} />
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

      <CalendarSidebarFooter
        panel={sidebar.panel}
        settingsShortcut={settingsShortcut}
        disabled={disabled}
        onChange={sidebar.openPanel}
      />
    </>
  );
}
