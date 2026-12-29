import type { LucideIcon } from "lucide-react";
import { PropertyRow } from "../../../../design-system/components";

interface EventDetailsTextProps {
  icon: LucideIcon;
  label: string;
  text: string;
}

export function EventDetailsText({ icon, label, text }: EventDetailsTextProps) {
  return (
    <PropertyRow icon={icon} label={label}>
      <p className="m-0 min-w-0 whitespace-pre-wrap break-words">{text}</p>
    </PropertyRow>
  );
}
