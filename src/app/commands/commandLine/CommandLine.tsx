import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { CommandLineDefinition } from "./commandLine.types";
import "./CommandLine.css";

interface CommandLineProps<TAction> {
  definition: CommandLineDefinition<TAction>;
  onExecute: (action: TAction) => void;
  onCancel: () => void;
  className?: string;
  label?: string;
}

export function CommandLine<TAction>({
  definition,
  onExecute,
  onCancel,
  className,
  label = "Command",
}: CommandLineProps<TAction>) {
  const id = useId();
  const inputElementRef = useRef<HTMLInputElement>(null);
  const activeRef = useRef<HTMLLIElement>(null);

  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(0);

  const suggestions = definition.suggest(value);
  const current = suggestions[Math.min(active, suggestions.length - 1)];
  const hasSuggestions = suggestions.length > 0;
  const listId = `${id}-list`;
  const optionId = (name: string) => `${id}-${name.replace(/\s+/g, "-")}`;

  useEffect(() => {
    activeRef.current?.scrollIntoView?.({
      block: "nearest",
      inline: "nearest",
    });
  }, [active, current?.name]);

  function complete(name: string) {
    setValue(`${name} `);
    setError(null);
    setActive(0);
    inputElementRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) {
      return;
    }

    if (event.key === "Escape") {
      if (event.nativeEvent.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      onCancel();
      return;
    }

    if (event.key === "Tab" && current) {
      event.preventDefault();
      complete(current.name);
      return;
    }

    if (hasSuggestions && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      event.stopPropagation();

      const step = event.key === "ArrowDown" ? 1 : -1;

      setActive((index) => (index + step + suggestions.length) % suggestions.length);

      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();

      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;

      const result = definition.parse(value);

      if (result.ok) {
        onExecute(result.action);
      } else {
        setError(result.message);
      }
    }
  }

  return (
    <div className={`command-line ${className ?? ""}`.trim()}>
      <span className="command-line__prefix" aria-hidden="true">
        :
      </span>

      <input
        ref={inputElementRef}
        autoFocus
        className="command-line__input"
        placeholder="Type a command"
        aria-label={label}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={hasSuggestions}
        aria-controls={hasSuggestions ? listId : undefined}
        aria-activedescendant={current ? optionId(current.name) : undefined}
        aria-invalid={error !== null}
        aria-describedby={error ? `${id}-error` : undefined}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setError(null);
          setActive(0);
        }}
        onKeyDown={handleKeyDown}
      />

      {error && (
        <span id={`${id}-error`} role="status" className="command-line__error">
          {error}
        </span>
      )}

      {hasSuggestions && (
        <div className="command-line__popup ds-popover ds-overlay-enter">
          <ul id={listId} role="listbox" aria-label="Commands" className="command-line__list">
            {suggestions.map((entry) => {
              const selected = entry === current;

              return (
                <li
                  key={entry.name}
                  ref={selected ? activeRef : undefined}
                  id={optionId(entry.name)}
                  role="option"
                  aria-selected={selected}
                  className="command-line__option"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => complete(entry.name)}
                >
                  <span className="command-line__usage">{entry.usage}</span>

                  <span className="command-line__description">{entry.description}</span>
                </li>
              );
            })}
          </ul>

          <div className="command-line__footer" aria-hidden="true">
            <span>
              <kbd>↑ ↓</kbd> Navigate
            </span>

            <span>
              <kbd>Tab</kbd> Complete
            </span>

            <span>
              <kbd>Esc</kbd> Close
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
