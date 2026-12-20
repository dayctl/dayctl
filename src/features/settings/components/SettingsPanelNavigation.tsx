import type { KeyboardEvent, Ref } from "react";

import { NavigationIndicator } from "../../../design-system/components";
import { SETTINGS_SECTIONS } from "../settingsSections";
import type { SettingsSectionId } from "../settingsSections";

interface SettingsPanelNavigationProps {
  ref?: Ref<HTMLElement>;
  active: SettingsSectionId;
  onSelect: (section: SettingsSectionId) => void;
}

export function SettingsPanelNavigation({ ref, active, onSelect }: SettingsPanelNavigationProps) {
  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>("button")];
    const index = items.indexOf(event.target as HTMLElement);

    if (!step || index < 0) return;

    event.preventDefault();
    items[(index + step + items.length) % items.length].focus();
  }

  return (
    <nav
      ref={ref}
      className="settings-panel__navigation"
      aria-label="Settings sections"
      onKeyDown={handleKeyDown}
    >
      <NavigationIndicator active={active} />
      {SETTINGS_SECTIONS.map(({ id, label, icon: Icon, secondary }) => (
        <button
          key={id}
          type="button"
          className="settings-panel__navigation-item"
          data-secondary={secondary}
          data-navigation-id={id}
          aria-current={id === active ? "page" : undefined}
          onClick={() => onSelect(id)}
        >
          <Icon className="size-icon-md shrink-0" aria-hidden="true" />
          <span className="truncate">{label}</span>
        </button>
      ))}
    </nav>
  );
}
