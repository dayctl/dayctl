import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { stepHistory } from "./commandHistory";
import type { CommandLineDefinition } from "./commandLine.types";
import "./CommandLine.css";

interface CommandLineProps<TAction> {
  definition: CommandLineDefinition<TAction>;
  onExecute: (action: TAction) => void;
  history?: readonly string[];
  onCancel: () => void;
  className?: string;
  label?: string;
}

export function CommandLine<TAction>({
  definition,
  onExecute,
  history = [],
  onCancel,
  className,
  label = "Command",
}: CommandLineProps<TAction>) {
  const id = useId();
  const inputElementRef = useRef<HTMLInputElement>(null);
  const activeRef = useRef<HTMLLIElement>(null);

  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [position, setPosition] = useState<number | null>(null);
  const [opener] = useState(() => document.activeElement);

  const suggestions = definition.suggest(value);
  const current = suggestions[Math.min(active ?? 0, suggestions.length - 1)];
  const description = error === null ? definition.describe?.(value) : null;
  const hasSuggestions = suggestions.length > 0;
  const listId = `${id}-list`;
  const optionId = (name: string) => `${id}-${name.replace(/\s+/g, "-")}`;

  useEffect(() => {
    activeRef.current?.scrollIntoView?.({
      block: "nearest",
      inline: "nearest",
    });
  }, [active, current?.name]);

  useEffect(
    () => () => {
      queueMicrotask(() => {
        const lost = !document.activeElement || document.activeElement === document.body;

        if (lost && opener instanceof HTMLElement && opener.isConnected) {
          opener.focus({ preventScroll: true });
        }
      });
    },
    [opener],
  );

  function change(next: string) {
    setValue(next);
    setError(null);
    setActive(null);
    setPosition(null);
  }

  function complete(name: string) {
    change(`${name} `);
    inputElementRef.current?.focus();
  }

  function recall(direction: -1 | 1): boolean {
    if (value !== "" && position === null) return false;

    const next = stepHistory(history, position, direction);

    if (next === null && position === null) return false;

    change(next === null ? "" : history[next]);
    setPosition(next);

    return true;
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

    if (event.key === "Tab" && !event.shiftKey && current) {
      event.preventDefault();
      complete(current.name);
      return;
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();

      const step = event.key === "ArrowDown" ? 1 : -1;

      if ((active !== null || !recall(step)) && hasSuggestions) {
        setActive((index) => ((index ?? 0) + step + suggestions.length) % suggestions.length);
      }

      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();

      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;

      const result = definition.parse(value);

      if (result.ok) {
        onExecute(result.action);
      } else if (active !== null && current) {
        complete(current.name);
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
        aria-describedby={error || description ? `${id}-message` : undefined}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        value={value}
        onChange={(event) => change(event.target.value)}
        onKeyDown={handleKeyDown}
      />

      {(error || description) && (
        <span
          id={`${id}-message`}
          role="status"
          className="command-line__message"
          data-failed={error !== null}
        >
          {error ?? description}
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
              <kbd>↵</kbd> Run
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
