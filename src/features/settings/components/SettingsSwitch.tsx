import { useId } from "react";

import { Switch } from "../../../design-system/components";
import type { SwitchProps } from "../../../design-system/components/Switch";
import { findSettingsDefinition } from "../search/settingsSearchCatalog";
import type { SettingsSearchId } from "../search/settingsSearchIds";
import { SettingsField } from "./SettingsField";

type SettingsSwitchProps = Pick<SwitchProps, "checked" | "onCheckedChange" | "disabled"> & {
  id: SettingsSearchId;
  accessibleLabel?: string;
  description?: string;
  error?: string;
};

export function SettingsSwitch({
  id,
  accessibleLabel,
  description,
  error,
  ...props
}: SettingsSwitchProps) {
  const descriptionId = useId();
  const definition = findSettingsDefinition(id);

  return (
    <SettingsField id={id} description={description} descriptionId={descriptionId} error={error}>
      <Switch
        {...props}
        aria-label={accessibleLabel ?? definition?.label ?? ""}
        aria-describedby={(description ?? definition?.description) ? descriptionId : undefined}
      />
    </SettingsField>
  );
}
