import { SidebarPanelHeader } from "../../../app/layouts/SidebarPanelHeader";
import { SyncConflictsPanel } from "../../accounts/SyncConflictsPanel";
import type { ConflictRepository } from "../../accounts/conflictRepository";
import { ChangelogPanel } from "../../changelog/ChangelogPanel";
import { SettingsLicenses } from "./SettingsAbout/SettingsLicenses";

export type SettingsSubpage =
  { id: "changelog" } | { id: "licenses" } | { id: "conflicts"; accountId: string };

interface SettingsPanelSubpageProps {
  subpage: SettingsSubpage;
  conflictRepository?: ConflictRepository;
  onBack: () => void;
}

export function SettingsPanelSubpage({
  subpage,
  conflictRepository,
  onBack,
}: SettingsPanelSubpageProps) {
  if (subpage.id === "changelog") return <ChangelogPanel onBack={onBack} />;
  if (subpage.id === "licenses") return <SettingsLicenses onBack={onBack} />;
  if (conflictRepository) {
    return (
      <SyncConflictsPanel
        repository={conflictRepository}
        accountId={subpage.accountId}
        onBack={onBack}
      />
    );
  }

  return (
    <section className="min-w-0 flex-1">
      <SidebarPanelHeader
        title="Synchronization issues"
        backLabel="Back to accounts"
        onBack={onBack}
      />
      <p className="px-4 text-xs text-secondary">
        Synchronization issues are unavailable in this build.
      </p>
    </section>
  );
}
