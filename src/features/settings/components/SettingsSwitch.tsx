import { useId } from "react";

import { Switch } from "../../../design-system/components";
import type { SwitchProps } from "../../../design-system/components/Switch";
import { SettingsField } from "./SettingsField";
import type { SettingsFieldProps } from "./SettingsField";

type SettingsSwitchProps = Pick<SettingsFieldProps, "id" | "label" | "description" | "error"> &
  Pick<SwitchProps, "checked" | "onCheckedChange" | "disabled"> & { accessibleLabel?: string };

export function SettingsSwitch({
  label,
  id,
  accessibleLabel = label,
  description,
  error,
  ...props
}: SettingsSwitchProps) {
  const descriptionId = useId();

  return (
    <SettingsField
      label={label}
      id={id}
      description={description}
      descriptionId={descriptionId}
      error={error}
    >
      <Switch
        {...props}
        aria-label={accessibleLabel}
        aria-describedby={description ? descriptionId : undefined}
      />
    </SettingsField>
  );
}
