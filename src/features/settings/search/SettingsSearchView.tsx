import { useMemo, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";

import { SearchField } from "../../../design-system/components";
import { SETTINGS_SECTIONS } from "../settingsSections";
import { SETTINGS_SEARCH_SHORTCUT } from "../../../app/keyboard/applicationShortcuts";
import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import type { SettingsSearchResult } from "./settingsSearch.types";
import { searchSettings } from "./settingsSearch";
import { tauriHaptics } from "../../../platform/tauri/haptics";
import { tauriSystemAppearance } from "../../../platform/tauri/systemAppearance";
import { getSettingsSearchEntries } from "./settingsSearchCatalog";
import { SettingsConfirmDialog } from "../components/SettingsConfirmDialog";
import { tauriReminders } from "../../../platform/tauri/reminders";
import { tauriConfigurationFile } from "../../../platform/tauri/configurationFile";

interface SettingsSearchProps {
  resetKey: string;
  updatesSupported: boolean;
  launchAtLoginSupported: boolean;
  restoreWindowSupported: boolean;
  onSelect: (result: SettingsSearchResult) => void;
  onEmptyEscape?: () => void;
  children: ReactNode;
}

function getRevealCopy(result: SettingsSearchResult | null) {
  if (result?.keymap) {
    const label = result.keymap.profile === "vim" ? "Vim" : "Standard";

    return {
      title: `Switch to the ${label} keymap?`,
      description: `This shortcut belongs to the ${label} keymap. Showing it makes ${label} your active keymap.`,
      action: "Switch and show",
    };
  }

  return {
    title: "Show advanced settings?",
    description: `“${result?.label ?? ""}” is an advanced setting. You can hide advanced settings again at any time.`,
    action: "Show advanced settings",
  };
}

export function SettingsSearchView({
  resetKey,
  updatesSupported,
  launchAtLoginSupported,
  restoreWindowSupported,
  onSelect,
  onEmptyEscape,
  children,
}: SettingsSearchProps) {
  const { preferences, update } = usePreferences();
  const { vimEnabled, keymap, advancedSettings } = preferences;
  const [revealing, setRevealing] = useState<SettingsSearchResult | null>(null);
  const [query, setQuery] = useState("");
  const [activeResult, setActiveResult] = useState(0);
  const [seenResetKey, setSeenResetKey] = useState(resetKey);
  const searchRef = useRef<HTMLInputElement>(null);
  const resultRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const entries = useMemo(
    () =>
      getSettingsSearchEntries({
        updates: updatesSupported,
        launchAtLogin: launchAtLoginSupported,
        restoreWindow: restoreWindowSupported,
        appIcon: tauriSystemAppearance.supported(),
        sidebarMaterial: tauriSystemAppearance.supported(),
        haptics: tauriHaptics.supported(),
        configuration: tauriConfigurationFile.supported(),
        notifications: tauriReminders.supported(),
      }),
    [launchAtLoginSupported, restoreWindowSupported, updatesSupported],
  );
  const results = useMemo(
    () => searchSettings(entries, query, keymap, vimEnabled ? "vim" : "standard"),
    [entries, query, keymap, vimEnabled],
  );

  if (seenResetKey !== resetKey) {
    setSeenResetKey(resetKey);
    setQuery("");
    setActiveResult(0);
    setRevealing(null);
  }

  function changeQuery(value: string) {
    setQuery(value);
    setActiveResult(0);
  }

  function selectResult(result: SettingsSearchResult, confirmed = false) {
    const hidden = result.keymap
      ? (result.keymap.profile === "vim") !== vimEnabled
      : result.advanced && !advancedSettings;

    if (hidden && !confirmed) return setRevealing(result);

    if (result.keymap) update({ vimEnabled: result.keymap.profile === "vim" });
    else if (hidden) update({ advancedSettings: true });
    setRevealing(null);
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
      onEmptyEscape?.();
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
      <div className="settings-panel__search" data-settings-search>
        <SearchField
          ref={searchRef}
          aria-label="Search settings"
          aria-keyshortcuts={SETTINGS_SEARCH_SHORTCUT.key}
          placeholder="Search settings"
          clearLabel="Clear settings search"
          shortcut={SETTINGS_SEARCH_SHORTCUT.key}
          value={query}
          onValueChange={changeQuery}
          onKeyDown={handleInputKeyDown}
        />
      </div>

      <div className="contents" hidden={Boolean(query)}>
        {children}
      </div>

      {query && (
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
                        {result.advanced && !advancedSettings ? "Advanced" : result.group}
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
      )}

      <SettingsConfirmDialog
        keepFocus
        open={revealing !== null}
        {...getRevealCopy(revealing)}
        onConfirm={() => revealing && selectResult(revealing, true)}
        onCancel={() => setRevealing(null)}
      />
    </>
  );
}
