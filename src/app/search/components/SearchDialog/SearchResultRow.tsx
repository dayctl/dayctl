import { createElement } from "react";
import { Check, ChevronRight, Circle, CircleCheck } from "lucide-react";

import { getCommandIcon } from "./commandIcons";
import type { SearchResult } from "./searchDialog.types";

interface SearchResultRowProps {
  id: string;
  result: SearchResult;
  active: boolean;
  onActivate: () => void;
  onSelect: () => void;
}

function ResultIcon({ result }: { result: SearchResult }) {
  if (result.kind === "task") {
    return createElement(result.completed ? CircleCheck : Circle, {
      "aria-hidden": true,
      className: "search-dialog__result-icon",
      style: result.color ? { color: result.color } : undefined,
      strokeWidth: 1.8,
    });
  }
  if (result.kind === "event" || result.color) {
    return (
      <span
        aria-hidden="true"
        className="search-dialog__calendar-dot"
        style={result.color ? { backgroundColor: result.color } : undefined}
      />
    );
  }

  return createElement(getCommandIcon(result.id), {
    "aria-hidden": true,
    className: "search-dialog__result-icon",
    strokeWidth: 1.6,
  });
}

export function SearchResultRow({
  id,
  result,
  active,
  onActivate,
  onSelect,
}: SearchResultRowProps) {
  const command = result.kind === "command" ? result : null;
  const description = [command?.shortcut, command?.detail].filter(Boolean).join(", ");

  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      aria-checked={command?.selected}
      aria-disabled={command?.disabled}
      aria-label={command?.title}
      aria-description={description || undefined}
      className="search-dialog__result"
      data-active={active}
      data-disabled={command?.disabled}
      onPointerMove={onActivate}
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={onSelect}
    >
      <span className="search-dialog__result-leading">
        <ResultIcon result={result} />
      </span>

      <span className="search-dialog__result-content">
        <span className="search-dialog__result-title">{result.title}</span>

        {result.kind !== "command" && result.subtitle && (
          <span className="search-dialog__result-subtitle">{result.subtitle}</span>
        )}
      </span>

      {command?.detail && <span className="search-dialog__detail">{command.detail}</span>}
      {command?.shortcut && <kbd className="search-dialog__shortcut">{command.shortcut}</kbd>}
      {command?.selected && (
        <Check aria-hidden="true" className="search-dialog__trailing-icon" strokeWidth={1.8} />
      )}
      {command?.nested && !command.disabled && (
        <ChevronRight
          aria-hidden="true"
          className="search-dialog__trailing-icon"
          strokeWidth={1.6}
        />
      )}
    </div>
  );
}
