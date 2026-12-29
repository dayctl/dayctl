import { useEffect } from "react";

import { usePreferences } from "../preferences/PreferencesProvider";
import { completePreferences } from "../preferences/preferenceParsing";
import { postToHost, readAppearance } from "./demoMessages";

export function useDemoAppearance(): void {
  const { preferences, update } = usePreferences();
  const { appearance, theme, darkTheme, accent } = preferences;

  useEffect(() => {
    const apply = (event: MessageEvent<unknown>) => {
      const requested = readAppearance(event);

      if (!requested) return;

      const parsed = completePreferences({ ...preferences, ...requested }, preferences);

      update({
        appearance: parsed.appearance,
        theme: parsed.theme,
        darkTheme: parsed.darkTheme,
        accent: parsed.accent,
      });
    };

    window.addEventListener("message", apply);

    return () => window.removeEventListener("message", apply);
  }, [preferences, update]);

  useEffect(() => {
    postToHost({
      type: "dayctl-demo:appearance",
      appearance: { appearance, theme, darkTheme, accent },
    });
  }, [appearance, theme, darkTheme, accent]);
}
