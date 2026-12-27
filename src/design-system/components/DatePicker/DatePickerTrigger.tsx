import * as Popover from "@radix-ui/react-popover";
import { ChevronDown } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export type DatePickerVariant = "field" | "heading";

interface DatePickerTriggerProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  text: ReactNode;
  variant: DatePickerVariant;
}

const variants: Record<DatePickerVariant, string> = {
  field: "w-full justify-between px-2 text-sm",
  heading:
    "max-w-full justify-start px-1 text-xl font-semibold tracking-tight compact:text-lg compact:min-h-control-touch",
};

export function DatePickerTrigger({ text, variant, className, ...props }: DatePickerTriggerProps) {
  return (
    <Popover.Trigger asChild>
      <button
        {...props}
        type="button"
        className={`ds-field flex min-h-control-compact min-w-0 cursor-pointer items-center gap-1 text-left tabular-nums pointer-coarse:min-h-control-touch ${variants[variant]} ${className ?? ""}`}
        data-field-variant="inline"
        data-keyboard-ignore
      >
        <span className="min-w-0 truncate">{text}</span>
        <ChevronDown className="size-icon-sm shrink-0 text-tertiary" aria-hidden="true" />
      </button>
    </Popover.Trigger>
  );
}
