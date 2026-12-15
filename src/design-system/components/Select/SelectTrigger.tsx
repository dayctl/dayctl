import * as SelectPrimitive from "@radix-ui/react-select";
import { ChevronDown } from "lucide-react";

import { SHORTCUT_CLASS } from "./selectStyles";

interface SelectTriggerProps {
  label: string;
  placeholder?: string;
  shortcut?: string;
  size: "compact" | "regular";
  invalid?: boolean;
  describedBy?: string;
  className?: string;
}

const sizes = {
  compact: "min-h-control-compact compact:min-h-control-touch pointer-coarse:min-h-control-touch",
  regular: "min-h-control-regular pointer-coarse:min-h-control-touch",
};

export function SelectTrigger({
  label,
  placeholder,
  shortcut,
  size,
  invalid,
  describedBy,
  className,
}: SelectTriggerProps) {
  return (
    <SelectPrimitive.Trigger
      className={`ds-field inline-flex shrink-0 cursor-pointer items-center justify-between gap-2 px-3 text-sm font-medium whitespace-nowrap ${sizes[size]} ${className ?? ""}`}
      aria-label={label}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      data-keyboard-ignore
    >
      <SelectPrimitive.Value className="min-w-0 truncate" placeholder={placeholder} />

      {shortcut && (
        <kbd aria-hidden="true" className={SHORTCUT_CLASS}>
          {shortcut}
        </kbd>
      )}

      <SelectPrimitive.Icon className="shrink-0">
        <ChevronDown className="size-icon-sm text-secondary" aria-hidden="true" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}
