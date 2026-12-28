import { MoreHorizontal, X } from "lucide-react";

import type { KeyboardProfile } from "../../../../app/keyboard/keymap";
import { DropdownMenu, IconButton } from "../../../../design-system/components";
import type { KeymapFilter } from "./keymapEdits";

const FILTERS: readonly KeymapFilter[] = ["all", "customized", "unassigned", "conflicting"];
const title = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

interface SettingsKeymapToolsProps {
  filter: KeymapFilter;
  profile: KeyboardProfile;
  customized: boolean;
  onFilterChange: (filter: KeymapFilter) => void;
  onReset: () => void;
}

export function SettingsKeymapTools({
  filter,
  profile,
  customized,
  onFilterChange,
  onReset,
}: SettingsKeymapToolsProps) {
  return (
    <span className="settings-keymap__tools-bar">
      {filter !== "all" && (
        <IconButton
          icon={X}
          size="compact"
          aria-label="Clear filter"
          onClick={() => onFilterChange("all")}
        />
      )}
      <DropdownMenu
        label={filter === "all" ? "Filter" : title(filter)}
        triggerClassName="settings-keymap__filter"
        items={FILTERS.map((value) => ({
          label: title(value),
          onSelect: () => onFilterChange(value),
        }))}
      />
      <DropdownMenu
        icon={MoreHorizontal}
        triggerAriaLabel="Keybinding options"
        items={[
          {
            label: `Reset ${profile === "vim" ? "Vim" : "Standard"} shortcuts…`,
            disabled: !customized,
            onSelect: onReset,
          },
        ]}
      />
    </span>
  );
}
