import type { KeyboardEvent, Ref } from "react";
import { flushSync } from "react-dom";

import { usePreferences } from "../../../app/preferences/PreferencesProvider";
import { NavigationIndicator } from "../../../design-system/components";
import type { SettingsSectionDefinition, SettingsSectionId } from "../settingsSections";

interface SettingsPanelNavigationProps {
  ref?: Ref<HTMLElement>;
  sections: readonly SettingsSectionDefinition[];
  active: SettingsSectionId;
  onSelect: (section: SettingsSectionId) => void;
  onEnter: () => void;
}

type Motion = "next" | "previous" | "first" | "last" | "enter";

const KEYS: Readonly<Record<string, Motion>> = {
  ArrowDown: "next",
  ArrowUp: "previous",
  Home: "first",
  End: "last",
  ArrowRight: "enter",
};
const VIM_KEYS: Readonly<Record<string, Motion>> = {
  j: "next",
  k: "previous",
  G: "last",
  l: "enter",
};

export function SettingsPanelNavigation({
  ref,
  sections,
  active,
  onSelect,
  onEnter,
}: SettingsPanelNavigationProps) {
  const { vimEnabled } = usePreferences().preferences;

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    const motion = KEYS[event.key] ?? (vimEnabled ? VIM_KEYS[event.key] : undefined);
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>("button")];
    const index = items.indexOf(event.target as HTMLElement);

    if (!motion || index < 0) return;

    event.preventDefault();
    if (motion === "enter") {
      flushSync(() => items[index].click());
      onEnter();
      return;
    }

    const { length } = items;
    const target = { next: index + 1, previous: index - 1 + length, first: 0, last: length - 1 };
    items[target[motion] % length].focus();
  }

  return (
    <nav
      ref={ref}
      className="settings-panel__navigation"
      aria-label="Settings sections"
      onKeyDown={handleKeyDown}
    >
      <NavigationIndicator active={active} />
      {sections.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          className="settings-panel__navigation-item"
          data-navigation-id={id}
          aria-current={id === active ? "page" : undefined}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true });
            onSelect(id);
          }}
        >
          <Icon className="size-icon-md shrink-0" aria-hidden="true" />
          <span className="truncate">{label}</span>
        </button>
      ))}
    </nav>
  );
}
