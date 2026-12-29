import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import type { ComponentPropsWithoutRef } from "react";
import { Check } from "lucide-react";

export type CheckboxProps = ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root> & {
  "aria-label": string;
};

const BOX_CLASS =
  "inline-grid size-control-compact min-w-control-compact place-items-center rounded-sm border-0 bg-control-unchecked p-0 text-accent-foreground cursor-pointer data-[state=checked]:bg-accent focus-visible:bg-focus-background disabled:cursor-not-allowed disabled:text-disabled disabled:opacity-55 pointer-coarse:size-control-touch pointer-coarse:min-w-control-touch";

export function Checkbox({ className, ...props }: CheckboxProps) {
  return (
    <CheckboxPrimitive.Root {...props} className={`${BOX_CLASS} ${className ?? ""}`}>
      <CheckboxPrimitive.Indicator className="grid place-items-center">
        <Check className="ds-check-enter size-icon-sm" aria-hidden="true" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}
