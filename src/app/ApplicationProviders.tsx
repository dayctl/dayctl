import type { ReactNode } from "react";

import { PrimaryActionHintContext } from "../design-system/components";
import { ReminderProvider } from "../features/reminders/ReminderProvider";
import { UpdateSnackbar } from "../features/updates/UpdateSnackbar";
import { ConfigurationNotice } from "./configuration/ConfigurationNotice";
import { PreferencesProvider, usePreferences } from "./preferences/PreferencesProvider";
import { UpdateProvider } from "./updates/updateProvider";

import "../design-system/global.css";

export function ApplicationProviders({ children }: { children: ReactNode }) {
  return (
    <PreferencesProvider>
      <PrimaryActionHints>
        <UpdateProvider>
          <ReminderProvider>{children}</ReminderProvider>
          <UpdateSnackbar />
          <ConfigurationNotice />
        </UpdateProvider>
      </PrimaryActionHints>
    </PreferencesProvider>
  );
}

function PrimaryActionHints({ children }: { children: ReactNode }) {
  const { shortcutHints } = usePreferences().preferences;

  return <PrimaryActionHintContext value={shortcutHints}>{children}</PrimaryActionHintContext>;
}
