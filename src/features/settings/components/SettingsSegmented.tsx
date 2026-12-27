import { SegmentedControl } from "../../../design-system/components";
import type { SelectItem } from "../../../design-system/components/Select/Select";
import { findSettingsDefinition } from "../search/settingsSearchCatalog";
import type { SettingsSearchId } from "../search/settingsSearchIds";
import { SettingsField } from "./SettingsField";

interface SettingsSegmentedProps<T extends string> {
  id: SettingsSearchId;
  description?: string;
  value: T;
  options: readonly SelectItem<T>[];
  onChange: (value: T) => void;
}

export function SettingsSegmented<T extends string>({
  id,
  description,
  ...props
}: SettingsSegmentedProps<T>) {
  return (
    <SettingsField id={id} description={description}>
      <SegmentedControl<T> {...props} label={findSettingsDefinition(id)?.label ?? ""} />
    </SettingsField>
  );
}
