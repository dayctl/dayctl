import type { Ref } from "react";

import { SETTINGS_SECTIONS } from "../settingsSections";
import type { SettingsSectionId } from "../settingsSections";

interface SettingsPanelNavigationProps {
  ref?: Ref<HTMLElement>;
  active: SettingsSectionId;
  updatesSupported: boolean;
  onSelect: (section: SettingsSectionId) => void;
}

export function SettingsPanelNavigation({
  ref,
  active,
  updatesSupported,
  onSelect,
}: SettingsPanelNavigationProps) {
  return (
    <nav ref={ref} className="settings-panel__navigation" aria-label="Settings sections">
      {SETTINGS_SECTIONS.filter((section) => section.id !== "updates" || updatesSupported).map(
        ({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className="settings-panel__navigation-item"
            aria-current={id === active ? "page" : undefined}
            onClick={() => onSelect(id)}
          >
            <Icon className="size-icon-md shrink-0" aria-hidden="true" />
            <span className="truncate">{label}</span>
          </button>
        ),
      )}
    </nav>
  );
}
