import * as SelectPrimitive from "@radix-ui/react-select";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import type { KeyboardEvent } from "react";

import { SelectContent } from "./SelectContent";
import { SelectTrigger } from "./SelectTrigger";

const SHORTCUT_TIMEOUT_MS = 1000;

export interface SelectItem<T extends string> {
  value: T;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  indicator?: ReactNode;
}

export interface SelectOptionGroup<T extends string> {
  label: string;
  options: readonly SelectItem<T>[];
}

export interface SelectProps<T extends string> {
  value: T;
  options: readonly SelectItem<T>[];
  groups?: readonly SelectOptionGroup<T>[];
  onChange: (value: T) => void;
  label: string;
  placeholder?: string;
  size?: "compact" | "regular";
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  showShortcuts?: boolean;
  className?: string;
}

export function Select<T extends string>({
  value,
  options,
  groups,
  onChange,
  label,
  placeholder,
  size = "regular",
  disabled,
  invalid,
  describedBy,
  showShortcuts = false,
  className,
}: SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const typed = useRef({ text: "", at: 0 });
  const selected = options.find((option) => option.value === value);

  function select(next: string) {
    const option = options.find((item) => item.value === next);

    if (option) {
      onChange(option.value);
    }
  }

  function handleShortcut(event: KeyboardEvent) {
    if (!showShortcuts || event.repeat || event.nativeEvent.isComposing) {
      return;
    }

    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
      return;
    }

    const now = performance.now();
    const text =
      (now - typed.current.at < SHORTCUT_TIMEOUT_MS ? typed.current.text : "") + event.key;
    const candidates = options.filter((item) => !item.disabled && item.shortcut?.startsWith(text));

    if (candidates.length === 0) {
      typed.current = { text: "", at: 0 };
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    const option = candidates.find((item) => item.shortcut === text);

    if (option) {
      typed.current = { text: "", at: 0 };
      onChange(option.value);
      setOpen(false);
    } else {
      typed.current = { text, at: now };
    }
  }

  return (
    <SelectPrimitive.Root
      value={value}
      onValueChange={select}
      open={open}
      onOpenChange={setOpen}
      disabled={disabled}
    >
      <SelectTrigger
        label={label}
        placeholder={placeholder}
        shortcut={showShortcuts ? selected?.shortcut : undefined}
        size={size}
        invalid={invalid}
        describedBy={describedBy}
        className={className}
      />

      <SelectContent
        options={options}
        groups={groups}
        showShortcuts={showShortcuts}
        onKeyDownCapture={handleShortcut}
      />
    </SelectPrimitive.Root>
  );
}
