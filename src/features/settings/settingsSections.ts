import {
  CalendarDays,
  CircleUserRound,
  Info,
  Keyboard,
  PanelsTopLeft,
  SlidersHorizontal,
  SunMoon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type SettingsSectionId =
  "general" | "appearance" | "workspace" | "calendar" | "keyboard" | "accounts" | "about";

export const SETTINGS_SECTIONS: readonly {
  id: SettingsSectionId;
  label: string;
  description: string;
  icon: LucideIcon;
  secondary?: boolean;
}[] = [
  {
    id: "general",
    label: "General",
    description: "Startup, formats and window behavior.",
    icon: SlidersHorizontal,
  },
  {
    id: "appearance",
    label: "Appearance",
    description: "Color, type and motion.",
    icon: SunMoon,
  },
  {
    id: "workspace",
    label: "Workspace",
    description: "Sidebar and status bar.",
    icon: PanelsTopLeft,
  },
  {
    id: "calendar",
    label: "Calendar",
    description: "New events, views and scrolling.",
    icon: CalendarDays,
  },
  { id: "keyboard", label: "Keyboard", description: "Keymap and shortcuts.", icon: Keyboard },
  {
    id: "accounts",
    label: "Accounts",
    description: "Calendars synced from other services.",
    icon: CircleUserRound,
  },
  {
    id: "about",
    label: "About",
    description: "Version, updates and licenses.",
    icon: Info,
    secondary: true,
  },
];
