import type { RefObject } from "react";
import type { CommandLineDefinition } from "./commandLine.types";

type Suggestion = ReturnType<CommandLineDefinition<unknown>["suggest"]>[number];

interface CommandLineSuggestionsProps {
  id: string;
  suggestions: readonly Suggestion[];
  current?: Suggestion;
  activeRef: RefObject<HTMLLIElement | null>;
  optionId: (name: string) => string;
  onComplete: (name: string) => void;
}

export function CommandLineSuggestions({
  id,
  suggestions,
  current,
  activeRef,
  optionId,
  onComplete,
}: CommandLineSuggestionsProps) {
  return (
    <div className="command-line__popup ds-popover ds-overlay-enter">
      <ul id={id} role="listbox" aria-label="Commands" className="command-line__list">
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
              onClick={() => onComplete(entry.name)}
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
  );
}
