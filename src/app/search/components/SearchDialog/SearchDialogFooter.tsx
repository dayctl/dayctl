import type { SearchMode } from "./searchDialog.types";

interface SearchDialogFooterProps {
  mode: SearchMode;
  nested: boolean;
}

const SCOPES = [
  [">", "Commands"],
  ["@", "Calendars"],
  ["#", "Settings"],
] as const;

export function SearchDialogFooter({ mode, nested }: SearchDialogFooterProps) {
  return (
    <footer className="search-dialog__footer">
      {mode === "palette" && !nested ? (
        SCOPES.map(([key, label]) => (
          <span key={key}>
            <kbd>{key}</kbd> {label}
          </span>
        ))
      ) : (
        <>
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> Navigate
          </span>
          <span>
            <kbd>↵</kbd> Select
          </span>
        </>
      )}
      <span className="search-dialog__footer-close">
        <kbd>Esc</kbd> {nested ? "Back" : "Close"}
      </span>
    </footer>
  );
}
