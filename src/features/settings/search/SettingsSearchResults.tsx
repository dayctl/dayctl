import type { KeyboardEvent, RefObject } from "react";

import { SETTINGS_SECTIONS } from "../settingsSections";
import type { SettingsSearchResult } from "./settingsSearch.types";

interface SettingsSearchResultsProps {
  results: readonly SettingsSearchResult[];
  activeResult: number;
  advancedSettings: boolean;
  resultRefs: RefObject<Array<HTMLButtonElement | null>>;
  onActivate: (index: number) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>, index: number) => void;
  onSelect: (result: SettingsSearchResult) => void;
}

export function SettingsSearchResults({
  results,
  activeResult,
  advancedSettings,
  resultRefs,
  onActivate,
  onKeyDown,
  onSelect,
}: SettingsSearchResultsProps) {
  return (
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
                onFocus={() => onActivate(index)}
                onKeyDown={(event) => onKeyDown(event, index)}
                onClick={() => onSelect(result)}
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
  );
}
