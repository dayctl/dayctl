import { useRef } from "react";
import type { ComponentPropsWithRef, KeyboardEvent } from "react";
import { Search, X } from "lucide-react";

import { IconButton } from "./IconButton";

interface SearchFieldProps extends Omit<ComponentPropsWithRef<"input">, "value" | "onChange"> {
  "aria-label": string;
  value: string;
  onValueChange: (value: string) => void;
  shortcut?: string;
  clearLabel?: string;
}

export function SearchField({
  value,
  onValueChange,
  shortcut,
  clearLabel = "Clear search",
  className,
  ref,
  ...props
}: SearchFieldProps) {
  const input = useRef<HTMLInputElement | null>(null);

  function clear() {
    onValueChange("");
    input.current?.focus();
  }

  function handleClearKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    clear();
  }

  return (
    <div className={`ds-search ${className ?? ""}`}>
      <Search className="ds-search__icon" aria-hidden="true" />
      <input
        {...props}
        ref={(element) => {
          input.current = element;
          if (typeof ref === "function") ref(element);
          else if (ref) ref.current = element;
        }}
        type="search"
        className="ds-search__input"
        value={value}
        onChange={(event) => onValueChange(event.currentTarget.value)}
        autoComplete="off"
        spellCheck={false}
      />
      {value ? (
        <IconButton
          icon={X}
          size="compact"
          className="ds-search__clear"
          aria-label={clearLabel}
          title="Clear search"
          onClick={clear}
          onKeyDown={handleClearKeyDown}
        />
      ) : (
        shortcut && (
          <kbd className="ds-search__hint" aria-hidden="true">
            {shortcut}
          </kbd>
        )
      )}
    </div>
  );
}
