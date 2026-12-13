import { SettingsPanel } from "../../../settings/SettingsPanel";
import type { SettingsSectionId } from "../../../settings/settingsSections";
import type { ConflictRepository } from "../../../accounts/conflictRepository";

interface CalendarPanelContentProps {
  settingsSection: SettingsSectionId;
  settingsDetailOpen: boolean;
  settingsNavigationRevision?: number;
  onSettingsSectionChange: (section: SettingsSectionId) => void;
  onSettingsDetailOpenChange: (open: boolean) => void;
  onBack: () => void;
  conflictRepository?: ConflictRepository;
}

export function CalendarPanelContent({
  settingsSection,
  settingsDetailOpen,
  settingsNavigationRevision,
  onSettingsSectionChange,
  onSettingsDetailOpenChange,
  onBack,
  conflictRepository,
}: CalendarPanelContentProps) {
  return (
    <SettingsPanel
      section={settingsSection}
      detailOpen={settingsDetailOpen}
      navigationRevision={settingsNavigationRevision}
      conflictRepository={conflictRepository}
      onSectionChange={onSettingsSectionChange}
      onDetailOpenChange={onSettingsDetailOpenChange}
      onBack={onBack}
    />
  );
}
