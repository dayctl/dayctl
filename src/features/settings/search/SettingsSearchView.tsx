import { useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { Search, X } from "lucide-react";

import { IconButton, Input } from "../../../design-system/components";
import { SETTINGS_SECTIONS } from "../settingsSections";
import { SETTINGS_SEARCH_SHORTCUT } from "../../../app/keyboard/applicationShortcuts";
import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import type { SettingsSearchResult } from "./settingsSearch.types";
import { searchSettings } from "./settingsSearch";
import { getSettingsSearchEntries } from "./settingsSearchCatalog";
import { KeymapSwitchDialog } from "./KeymapSwitchDialog";

interface SettingsSearchProps {
  updatesSupported: boolean;
  launchAtLoginSupported: boolean;
  restoreWindowSupported: boolean;
  onSelect: (result: SettingsSearchResult) => void;
  onEmptyEscape: () => void;
}

export function SettingsSearchView({
  updatesSupported,
  launchAtLoginSupported,
  restoreWindowSupported,
  onSelect,
  onEmptyEscape,
}: SettingsSearchProps) {
  const { preferences, update } = usePreferences();
  const { vimEnabled, keymap } = preferences;
  const [switching, setSwitching] = useState<SettingsSearchResult | null>(null);
  const [query, setQuery] = useState("");
  const [activeResult, setActiveResult] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const resultRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const entries = useMemo(
    () =>
      getSettingsSearchEntries({
        updates: updatesSupported,
        launchAtLogin: launchAtLoginSupported,
        restoreWindow: restoreWindowSupported,
      }),
    [launchAtLoginSupported, restoreWindowSupported, updatesSupported],
  );
  const results = useMemo(
    () => searchSettings(entries, query, keymap, vimEnabled ? "vim" : "standard"),
    [entries, query, keymap, vimEnabled],
  );

  function changeQuery(value: string) {
    setQuery(value);
    setActiveResult(0);
  }

  function selectResult(result: SettingsSearchResult, confirmed = false) {
    if (result.keymap && !confirmed && (result.keymap.profile === "vim") !== vimEnabled) {
      return setSwitching(result);
    }

    if (result.keymap) update({ vimEnabled: result.keymap.profile === "vim" });
    setSwitching(null);
    changeQuery("");
    onSelect(result);
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && query) {
      event.preventDefault();
      changeQuery("");
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      onEmptyEscape();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!results.length) return;
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = (activeResult + step + results.length) % results.length;
      setActiveResult(next);
      resultRefs.current[next]?.focus();
    } else if (event.key === "Enter" && results.length) {
      event.preventDefault();
      selectResult(results[activeResult]);
    }
  }

  function handleResultKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.nativeEvent.isComposing) return;
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && results.length) {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = (index + step + results.length) % results.length;
      setActiveResult(next);
      resultRefs.current[next]?.focus();
    } else if (event.key === "Escape" && query) {
      event.preventDefault();
      changeQuery("");
      searchRef.current?.focus();
    } else if (event.key === "Enter") {
      event.preventDefault();
      selectResult(results[index]);
    }
  }

  return (
    <>
      <div className="settings-panel__search-wrap" data-settings-search>
        <Search className="settings-panel__search-icon" aria-hidden="true" />
        <Input
          ref={searchRef}
          type="search"
          aria-label="Search settings"
          aria-keyshortcuts={SETTINGS_SEARCH_SHORTCUT.key}
          placeholder="Search settings..."
          value={query}
          onChange={(event) => changeQuery(event.currentTarget.value)}
          onKeyDown={handleInputKeyDown}
          autoComplete="off"
          spellCheck={false}
        />
        {query && (
          <IconButton
            icon={X}
            size="compact"
            aria-label="Clear settings search"
            title="Clear search"
            onKeyDown={(event) => {
              if (event.key === "Escape" && query) {
                event.preventDefault();
                changeQuery("");
                searchRef.current?.focus();
              }
            }}
            onClick={() => {
              changeQuery("");
              searchRef.current?.focus();
            }}
          />
        )}

        {!query && (
          <kbd className="settings-panel__search-hint" aria-hidden="true">
            {SETTINGS_SEARCH_SHORTCUT.key}
          </kbd>
        )}
      </div>

      {query ? (
        <div
          className="settings-panel__results"
          aria-label="Settings search results"
          data-settings-search
        >
          <p className="sr-only" role="status" aria-live="polite">
            {results.length} {results.length === 1 ? "result" : "results"}
          </p>
          {results.length ? (
            <ul className="settings-panel__result-list">
              {results.map((result, index) => (
                <li key={result.id}>
                  <button
                    ref={(element) => {
                      resultRefs.current[index] = element;
                    }}
                    type="button"
                    className="settings-panel__result"
                    aria-current={index === activeResult ? "true" : undefined}
                    onFocus={() => setActiveResult(index)}
                    onKeyDown={(event) => handleResultKeyDown(event, index)}
                    onClick={() => selectResult(result)}
                  >
                    <span className="settings-panel__result-main">
                      <span className="settings-panel__result-label">{result.label}</span>
                      <span className="settings-panel__result-location">
                        {SETTINGS_SECTIONS.find((item) => item.id === result.section)?.label} ·{" "}
                        {result.group}
                      </span>
                    </span>
                    {result.shortcut && (
                      <kbd className="settings-panel__result-binding">{result.shortcut}</kbd>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="settings-panel__empty">No matching settings</p>
          )}
        </div>
      ) : null}

      <KeymapSwitchDialog
        result={switching}
        onConfirm={(result) => selectResult(result, true)}
        onCancel={() => setSwitching(null)}
      />
    </>
  );
}
