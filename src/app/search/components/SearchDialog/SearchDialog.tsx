import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { Search, X } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";

import type { SearchDialogProps, SearchResult } from "./searchDialog.types";
import { getSearchResultKey } from "./searchDialog.types";
import { SearchDialogResults } from "./SearchDialogResults";
import { SearchDialogFooter } from "./SearchDialogFooter";
import "./SearchDialog.css";

const COPY = {
  search: { title: "Search events", placeholder: "Search events...", empty: "Search for an event" },
  palette: {
    title: "Command palette",
    placeholder: "Search commands, events and settings...",
    empty: "No commands available",
  },
} as const;

export function SearchDialog({
  open,
  mode,
  query,
  step,
  results,
  loading = false,
  error,
  notice,
  onQueryChange,
  onOpenChange,
  onBack,
  onSelect,
}: SearchDialogProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const transferFocusRef = useRef(false);
  const panelFocusRef = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const copy = COPY[mode];
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const selectedIndex = results.findIndex((result) => getSearchResultKey(result) === activeKey);
  const activeIndex = selectedIndex >= 0 ? selectedIndex : results.length ? 0 : -1;
  const activeResult = results[activeIndex];
  const activeOptionId = activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined;

  useEffect(() => {
    if (!open || !activeOptionId) return;
    const option = document.getElementById(activeOptionId);
    if (option && listRef.current?.contains(option)) {
      option.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
  }, [open, activeOptionId]);

  function changeQuery(value: string) {
    setActiveKey(null);
    onQueryChange(value);
  }

  function goBack(back: () => void) {
    setActiveKey(null);
    back();
  }

  function select(result: SearchResult) {
    transferFocusRef.current = onSelect(result) !== false;
    if (result.kind === "command" && result.nested) {
      setActiveKey(null);
      inputRef.current?.focus();
    }
    panelFocusRef.current =
      transferFocusRef.current &&
      result.kind === "command" &&
      (result.id === "help.open" || result.id === "settings.open");
  }

  function moveSelection(direction: number) {
    if (!results.length) return;
    const next = (activeIndex + direction + results.length) % results.length;
    setActiveKey(getSearchResultKey(results[next]));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    if (event.key === "Backspace" && query === "" && onBack && !event.repeat) {
      event.preventDefault();
      goBack(onBack);
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        moveSelection(1);
        break;
      case "ArrowUp":
        event.preventDefault();
        moveSelection(-1);
        break;
      case "Enter":
        event.preventDefault();
        if (activeResult && !event.repeat) select(activeResult);
        break;
      default:
        break;
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setActiveKey(null);
          onOpenChange(false);
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="search-dialog__overlay" />
        <Dialog.Content
          className="search-dialog"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            const active = document.activeElement;
            openerRef.current =
              active instanceof HTMLElement && active !== document.body ? active : null;
            transferFocusRef.current = false;
            panelFocusRef.current = false;
            inputRef.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            if (transferFocusRef.current) {
              event.preventDefault();
              transferFocusRef.current = false;
              if (panelFocusRef.current) {
                document
                  .querySelector<HTMLElement>(".app-shell__page button, #app-sidebar button")
                  ?.focus({ preventScroll: true });
              }
              panelFocusRef.current = false;
            } else if (openerRef.current?.isConnected) {
              event.preventDefault();
              openerRef.current.focus();
            } else {
              event.preventDefault();
              document.getElementById("main-content")?.focus({ preventScroll: true });
            }
          }}
          onEscapeKeyDown={(event) => {
            if (!onBack) return;
            event.preventDefault();
            goBack(onBack);
          }}
          onKeyDown={(event) => {
            if (event.target !== inputRef.current) event.stopPropagation();
          }}
        >
          <Dialog.Title className="search-dialog__sr-only">{copy.title}</Dialog.Title>
          <div className="search-dialog__header">
            <Search aria-hidden="true" className="search-dialog__search-icon" strokeWidth={1.7} />
            {step && <span className="search-dialog__step">{step.label}</span>}
            <input
              ref={inputRef}
              className="search-dialog__input"
              type="text"
              role="combobox"
              aria-label={step?.label ?? copy.title}
              aria-autocomplete="list"
              aria-expanded={open}
              aria-controls={listId}
              aria-activedescendant={activeOptionId}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder={step?.prompt ?? copy.placeholder}
              value={query}
              onChange={(event) => changeQuery(event.target.value)}
              onKeyDown={handleKeyDown}
            />
            {query.length > 0 && (
              <button
                type="button"
                className="search-dialog__clear"
                aria-label="Clear search"
                onClick={() => {
                  changeQuery("");
                  inputRef.current?.focus();
                }}
              >
                <X aria-hidden="true" size={16} strokeWidth={1.8} />
              </button>
            )}
            <Dialog.Close className="search-dialog__close" aria-label="Close search">
              Close
            </Dialog.Close>
          </div>
          <div ref={listRef}>
            <SearchDialogResults
              id={listId}
              results={results}
              activeKey={activeKey}
              onActivate={setActiveKey}
              onSelect={select}
            />
          </div>
          {loading && (
            <div role="status" className="search-dialog__empty">
              Loading local events…
            </div>
          )}
          {error && (
            <div role="status" className="search-dialog__empty">
              {error}
            </div>
          )}
          {notice && (
            <div role="status" className="search-dialog__empty">
              {notice}
            </div>
          )}
          {!loading && !error && !notice && !results.length && (
            <div role="status" className="search-dialog__empty">
              {query.trim() ? "No results found" : copy.empty}
            </div>
          )}
          <SearchDialogFooter mode={mode} nested={onBack !== undefined} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
