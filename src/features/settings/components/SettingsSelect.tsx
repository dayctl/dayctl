import { Select } from "../../../design-system/components";
import type { SelectProps } from "../../../design-system/components/Select/Select";
import { SettingsField } from "./SettingsField";
import type { SettingsFieldProps } from "./SettingsField";

type SettingsSelectProps<T extends string> = Pick<
  SettingsFieldProps,
  "id" | "label" | "description"
> &
  Pick<SelectProps<T>, "value" | "options" | "onChange" | "disabled"> & {
    accessibleLabel?: string;
  };

export function SettingsSelect<T extends string>({
  label,
  id,
  accessibleLabel = label,
  description,
  ...props
}: SettingsSelectProps<T>) {
  return (
    <SettingsField id={id} label={label} description={description}>
      <Select<T> {...props} label={accessibleLabel} size="compact" />
    </SettingsField>
  );
}
