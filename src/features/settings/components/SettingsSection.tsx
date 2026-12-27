import { useId } from "react";
import type { ReactNode } from "react";

import { useAdvancedSettings } from "../hooks/useAdvancedSettings";

interface SettingsSectionProps {
  title: string;
  action?: ReactNode;
  advanced?: boolean;
  children: ReactNode;
}

export function SettingsSection({
  title,
  action,
  advanced = false,
  children,
}: SettingsSectionProps) {
  const id = useId();
  const visible = useAdvancedSettings() || !advanced;

  if (!visible) return null;

  return (
    <section
      className="settings-section"
      aria-labelledby={id}
      data-advanced={advanced || undefined}
    >
      <div className="settings-section__header">
        <h4 id={id} className="settings-section__heading">
          {title}
        </h4>

        {action}
      </div>

      <div className="settings-section__content">{children}</div>
    </section>
  );
}
