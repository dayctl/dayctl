import { Select } from "../../../design-system/components";
import type { SelectProps } from "../../../design-system/components/Select/Select";
import { findSettingsDefinition } from "../search/settingsSearchCatalog";
import type { SettingsSearchId } from "../search/settingsSearchIds";
import { SettingsField } from "./SettingsField";

type SettingsSelectProps<T extends string> = Pick<
  SelectProps<T>,
  "value" | "options" | "onChange" | "disabled"
> & { id: SettingsSearchId; accessibleLabel?: string };

export function SettingsSelect<T extends string>({
  id,
  accessibleLabel = findSettingsDefinition(id)?.label ?? "",
  ...props
}: SettingsSelectProps<T>) {
  return (
    <SettingsField id={id}>
      <Select<T> {...props} label={accessibleLabel} size="compact" />
    </SettingsField>
  );
}
