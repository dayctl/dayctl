import type { SettingsSectionId } from "../settingsSections";
import { SettingsAbout } from "./SettingsAbout/SettingsAbout";
import { SettingsAccounts } from "./SettingsAccounts/SettingsAccounts";
import { SettingsAppearance } from "./SettingsAppearance/SettingsAppearance";
import { SettingsCalendar } from "./SettingsCalendar/SettingsCalendar";
import { SettingsGeneral } from "./SettingsGeneral/SettingsGeneral";
import { SettingsKeyboard } from "./SettingsKeyboard/SettingsKeyboard";
import { SettingsUpdates } from "./SettingsUpdates/SettingsUpdates";

interface SettingsPanelSectionProps {
  section: SettingsSectionId;
  onOpenChangelog: () => void;
  onReviewConflicts: (accountId: string) => void;
}

export function SettingsPanelSection({
  section,
  onOpenChangelog,
  onReviewConflicts,
}: SettingsPanelSectionProps) {
  switch (section) {
    case "general":
      return <SettingsGeneral />;
    case "appearance":
      return <SettingsAppearance />;
    case "calendar":
      return <SettingsCalendar />;
    case "keyboard":
      return <SettingsKeyboard />;
    case "accounts":
      return <SettingsAccounts onReviewConflicts={onReviewConflicts} />;
    case "updates":
      return <SettingsUpdates />;
    case "about":
      return <SettingsAbout onOpenChangelog={onOpenChangelog} />;
  }
}
