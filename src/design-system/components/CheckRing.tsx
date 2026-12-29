import type { ComponentPropsWithoutRef } from "react";
import { Check } from "lucide-react";

type CheckRingProps = Omit<ComponentPropsWithoutRef<"button">, "onClick" | "children"> & {
  "aria-label": string;
  checked: boolean;
  level?: 0 | 1 | 2 | 3;
  onToggle: () => void;
};

export function CheckRing({ checked, level, className, onToggle, ...props }: CheckRingProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      {...props}
      data-level={level || undefined}
      data-state={checked ? "checked" : "unchecked"}
      className={`ds-check-ring ${className ?? ""}`}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
    >
      {checked && <Check className="ds-check-enter" aria-hidden="true" />}
    </button>
  );
}
