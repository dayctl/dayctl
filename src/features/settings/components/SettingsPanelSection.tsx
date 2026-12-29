import type { SettingsSectionId } from "../settingsSections";
import { SettingsAbout } from "./SettingsAbout/SettingsAbout";
import { SettingsAccounts } from "./SettingsAccounts/SettingsAccounts";
import { SettingsAppearance } from "./SettingsAppearance/SettingsAppearance";
import { SettingsCalendar } from "./SettingsCalendar/SettingsCalendar";
import { SettingsConfiguration } from "./SettingsConfiguration/SettingsConfiguration";
import { SettingsGeneral } from "./SettingsGeneral/SettingsGeneral";
import { SettingsKeyboard } from "./SettingsKeyboard/SettingsKeyboard";
import { SettingsNotifications } from "./SettingsNotifications/SettingsNotifications";
import { SettingsTasks } from "./SettingsTasks/SettingsTasks";
import { SettingsWorkspace } from "./SettingsWorkspace/SettingsWorkspace";

interface SettingsPanelSectionProps {
  section: SettingsSectionId;
  onOpenChangelog: () => void;
  onOpenLicenses: () => void;
  onReviewConflicts: (accountId: string) => void;
}

export function SettingsPanelSection({
  section,
  onOpenChangelog,
  onOpenLicenses,
  onReviewConflicts,
}: SettingsPanelSectionProps) {
  switch (section) {
    case "general":
      return <SettingsGeneral />;
    case "appearance":
      return <SettingsAppearance />;
    case "calendar":
      return <SettingsCalendar />;
    case "tasks":
      return <SettingsTasks />;
    case "notifications":
      return <SettingsNotifications />;
    case "keyboard":
      return <SettingsKeyboard />;
    case "accounts":
      return <SettingsAccounts onReviewConflicts={onReviewConflicts} />;
    case "workspace":
      return <SettingsWorkspace />;
    case "configuration":
      return <SettingsConfiguration />;
    case "about":
      return <SettingsAbout onOpenChangelog={onOpenChangelog} onOpenLicenses={onOpenLicenses} />;
  }
}
