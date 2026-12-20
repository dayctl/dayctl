import type { ReactNode } from "react";

export interface SettingsFieldProps {
  id?: string;
  label: string;
  description?: string;
  descriptionId?: string;
  error?: string;
  children: ReactNode;
}

export function SettingsField({
  id,
  label,
  description,
  descriptionId,
  error,
  children,
}: SettingsFieldProps) {
  return (
    <div id={id} className="settings-field">
      <div className="settings-field__text">
        <span className="settings-field__label" aria-hidden="true">
          {label}
        </span>

        {description && (
          <p id={descriptionId} className="settings-field__description">
            {description}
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
