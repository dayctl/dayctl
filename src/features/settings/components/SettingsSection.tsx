import { useId } from "react";
import type { ReactNode } from "react";

interface SettingsSectionProps {
  title: string;
  children: ReactNode;
}

export function SettingsSection({ title, children }: SettingsSectionProps) {
  const id = useId();

  return (
    <section className="settings-section" aria-labelledby={id}>
      <h4 id={id} className="settings-section__heading">
        {title}
      </h4>

      <div className="settings-section__content">{children}</div>
    </section>
  );
}
