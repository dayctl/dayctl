import { useAdvancedSettings } from "../hooks/useAdvancedSettings";
import { findSettingsDefinition } from "../search/settingsSearchCatalog";
import type { SettingsSearchId } from "../search/settingsSearchIds";
import type { ReactNode } from "react";

interface SettingsFieldContent {
  description?: string;
  descriptionId?: string;
  error?: string;
  stacked?: boolean;
  wide?: boolean;
}

export type SettingsFieldProps = SettingsFieldContent &
  ({ id: SettingsSearchId; label?: string } | { id?: undefined; label: string });

export function SettingsField({
  id,
  label,
  description,
  descriptionId,
  error,
  stacked = false,
  wide = false,
  children,
}: SettingsFieldProps & { children: ReactNode }) {
  const advanced = useAdvancedSettings();
  const definition = findSettingsDefinition(id);
  const text = description ?? definition?.description;

  if (definition?.advanced && !advanced) return null;

  return (
    <div
      id={id}
      className="settings-field"
      data-stacked={stacked || undefined}
      data-wide={wide || undefined}
      data-advanced={definition?.advanced}
    >
      <div className="settings-field__text">
        <span className="settings-field__label" aria-hidden="true">
          {label ?? definition?.label}
        </span>

        {text && (
          <p id={descriptionId} className="settings-field__description">
            {text}
          </p>
        )}

        {error && (
          <p className="settings-field__description text-danger" role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="settings-field__control">{children}</div>
    </div>
  );
}
