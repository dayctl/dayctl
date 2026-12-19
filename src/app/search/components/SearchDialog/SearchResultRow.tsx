import type { SearchResult } from "./searchDialog.types";
import { CornerDownLeft, Terminal } from "lucide-react";

interface SearchResultRowProps {
  id: string;
  result: SearchResult;
  active: boolean;
  onActivate: () => void;
  onSelect: () => void;
}

function ResultIcon({ result }: { result: SearchResult }) {
  if (result.kind === "event") {
    return (
      <span
        aria-hidden="true"
        className="search-dialog__calendar-dot"
        style={result.color ? { backgroundColor: result.color } : undefined}
      />
    );
  }

  return <Terminal aria-hidden="true" className="search-dialog__result-icon" strokeWidth={1.6} />;
}

export function SearchResultRow({
  id,
  result,
  active,
  onActivate,
  onSelect,
}: SearchResultRowProps) {
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      aria-label={result.kind === "command" ? result.title : undefined}
      aria-description={result.kind === "command" ? result.shortcut : undefined}
      className="search-dialog__result"
      data-active={active}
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

        {result.kind === "event" && (
          <span className="search-dialog__result-subtitle">{result.subtitle}</span>
        )}
      </span>

      {result.kind === "command" && result.shortcut && (
        <kbd className="search-dialog__shortcut">{result.shortcut}</kbd>
      )}

      {active && (
        <CornerDownLeft
          aria-hidden="true"
          className="search-dialog__enter-icon"
          strokeWidth={1.6}
        />
      )}
    </div>
  );
}
