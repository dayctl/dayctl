import { Repeat } from "lucide-react";

interface EventRepeatIconProps {
  className?: string;
}

export function EventRepeatIcon({ className }: EventRepeatIconProps) {
  return <Repeat className={className} size={12} aria-hidden="true" />;
}
