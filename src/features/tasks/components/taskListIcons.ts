import {
  BookOpen,
  Briefcase,
  CodeXml,
  Dumbbell,
  GraduationCap,
  Heart,
  House,
  List,
  Plane,
  ShoppingCart,
  Star,
  Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export const TASK_LIST_ICONS: Readonly<Record<string, { label: string; icon: LucideIcon }>> = {
  list: { label: "List", icon: List },
  briefcase: { label: "Work", icon: Briefcase },
  house: { label: "Home", icon: House },
  heart: { label: "Health", icon: Heart },
  book: { label: "Reading", icon: BookOpen },
  code: { label: "Code", icon: CodeXml },
  study: { label: "Study", icon: GraduationCap },
  cart: { label: "Shopping", icon: ShoppingCart },
  plane: { label: "Travel", icon: Plane },
  wallet: { label: "Money", icon: Wallet },
  fitness: { label: "Fitness", icon: Dumbbell },
  star: { label: "Star", icon: Star },
};

export function getTaskListIcon(id: string): LucideIcon {
  return (TASK_LIST_ICONS[id] ?? TASK_LIST_ICONS.list).icon;
}
