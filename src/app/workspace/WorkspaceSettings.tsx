import type { ConflictRepository } from "../../features/accounts/conflictRepository";
import { SettingsPanel } from "../../features/settings/SettingsPanel";
import type { SidebarLayoutController } from "../layouts/useSidebarLayout";

interface WorkspaceSettingsProps {
  sidebar: SidebarLayoutController;
  conflictRepository?: ConflictRepository;
}

export function WorkspaceSettings({ sidebar, conflictRepository }: WorkspaceSettingsProps) {
  return (
    <SettingsPanel
      section={sidebar.settingsSection}
      detailOpen={sidebar.settingsDetailOpen}
      navigationRevision={sidebar.settingsNavigationRevision}
      conflictRepository={conflictRepository}
      onSectionChange={sidebar.setSettingsSection}
      onDetailOpenChange={sidebar.setSettingsDetailOpen}
      onBack={sidebar.closePanel}
    />
  );
}
