import { useId } from "react";
import type { ReactNode } from "react";

interface SettingsSectionProps {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}

export function SettingsSection({ title, action, children }: SettingsSectionProps) {
  const id = useId();

  return (
    <section className="settings-section" aria-labelledby={id}>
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
