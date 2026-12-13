import {
  CalendarDays,
  CircleUserRound,
  Info,
  Keyboard,
  RefreshCw,
  SlidersHorizontal,
  SunMoon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type SettingsSectionId =
  "general" | "appearance" | "calendar" | "keyboard" | "accounts" | "updates" | "about";

export const SETTINGS_SECTIONS: readonly {
  id: SettingsSectionId;
  label: string;
  icon: LucideIcon;
}[] = [
  { id: "general", label: "General", icon: SlidersHorizontal },
  { id: "appearance", label: "Appearance", icon: SunMoon },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "keyboard", label: "Keyboard", icon: Keyboard },
  { id: "accounts", label: "Accounts", icon: CircleUserRound },
  { id: "updates", label: "Updates", icon: RefreshCw },
  { id: "about", label: "About", icon: Info },
];
