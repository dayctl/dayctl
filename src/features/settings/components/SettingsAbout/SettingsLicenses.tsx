import { useEffect, useState } from "react";

import { SidebarPanelHeader } from "../../../../app/layouts/SidebarPanelHeader";

export function SettingsLicenses({ onBack }: { onBack: () => void }) {
  const [text, setText] = useState("");

  useEffect(() => {
    let active = true;
    document
      .querySelector<HTMLElement>('[aria-label="Back to settings"]')
      ?.focus({ preventScroll: true });
    Promise.all([
      import("../../../../../LICENSE?raw"),
      import("../../../../../THIRD_PARTY_NOTICES.md?raw"),
    ]).then(
      ([license, notices]) => {
        if (active) setText(`${license.default}\n${notices.default}`);
      },
      () => {
        if (active) setText("Licenses could not be loaded.");
      },
    );
    return () => {
      active = false;
    };
  }, []);

  function back() {
    onBack();
    requestAnimationFrame(() => document.getElementById("settings-about-licenses")?.focus());
  }

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col" aria-label="Licenses">
      <SidebarPanelHeader title="Licenses" backLabel="Back to settings" onBack={back} />
      <pre
        tabIndex={0}
        className="m-0 min-h-0 flex-1 overflow-auto px-5 pb-6 font-sans text-xs leading-normal break-words whitespace-pre-wrap text-secondary select-text"
      >
        {text}
      </pre>
    </section>
  );
}
