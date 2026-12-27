import {
  Bell,
  CalendarDays,
  CircleUserRound,
  FileCog,
  Info,
  Keyboard,
  PanelsTopLeft,
  SlidersHorizontal,
  SunMoon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type SettingsSectionId =
  | "general"
  | "accounts"
  | "calendar"
  | "notifications"
  | "appearance"
  | "keyboard"
  | "workspace"
  | "configuration"
  | "about";

export interface SettingsSectionDefinition {
  id: SettingsSectionId;
  label: string;
  icon: LucideIcon;
  advanced?: boolean;
}

export const SETTINGS_SECTIONS: readonly SettingsSectionDefinition[] = [
  { id: "general", label: "General", icon: SlidersHorizontal },
  { id: "accounts", label: "Accounts", icon: CircleUserRound },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "appearance", label: "Appearance", icon: SunMoon },
  { id: "keyboard", label: "Keyboard", icon: Keyboard },
  { id: "workspace", label: "Workspace", icon: PanelsTopLeft, advanced: true },
  { id: "configuration", label: "Configuration", icon: FileCog, advanced: true },
  { id: "about", label: "About", icon: Info },
];

export function findSettingsSection(id: unknown): SettingsSectionId | undefined {
  return SETTINGS_SECTIONS.find((section) => section.id === id)?.id;
}
