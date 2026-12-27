import * as SelectPrimitive from "@radix-ui/react-select";
import type { KeyboardEventHandler } from "react";

import type { SelectItem } from "./Select";
import type { SelectOptionGroup } from "./Select";
import { SelectOption } from "./SelectOption";

interface SelectContentProps {
  options: readonly SelectItem<string>[];
  groups?: readonly SelectOptionGroup<string>[];
  showShortcuts: boolean;
  onKeyDownCapture: KeyboardEventHandler;
}

export function SelectContent({
  options,
  groups,
  showShortcuts,
  onKeyDownCapture,
}: SelectContentProps) {
  const sections = groups ?? [{ label: "", options }];

  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        position="popper"
        align="end"
        sideOffset={6}
        collisionPadding={12}
        className="ds-popover ds-overlay-enter z-50 max-h-[var(--radix-select-content-available-height)] min-w-[max(10rem,var(--radix-select-trigger-width))] overflow-hidden"
        data-keyboard-ignore
        onKeyDownCapture={onKeyDownCapture}
      >
        <SelectPrimitive.Viewport className="p-1">
          {sections.map((section, index) => (
            <SelectPrimitive.Group
              key={`${section.label || section.options[0]?.value || "section"}-${index}`}
            >
              {section.label && (
                <SelectPrimitive.Label
                  key={`${section.label}-label`}
                  className="truncate px-2 py-1 text-xs text-secondary"
                >
                  {section.label}
                </SelectPrimitive.Label>
              )}
              {section.options.map((option) => (
                <SelectOption key={option.value} option={option} showShortcut={showShortcuts} />
              ))}
            </SelectPrimitive.Group>
          ))}
        </SelectPrimitive.Viewport>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}
