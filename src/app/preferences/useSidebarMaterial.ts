import { useEffect } from "react";

import type { Preferences } from "./preferenceDefaults";
import { DEFAULT_THEME_ID } from "../../design-system/themes/themes";
import { tauriSystemAppearance } from "../../platform/tauri/systemAppearance";
import type { SystemAppearance } from "../../platform/tauri/systemAppearance";
import { useMediaQuery } from "../../shared/useMediaQuery";
import { useActiveTheme } from "./useActiveTheme";

interface SidebarConditions {
  system: SystemAppearance | null;
  increaseContrast: boolean;
  theme: string;
}

export function isSidebarTranslucent(
  material: Preferences["sidebarMaterial"],
  { system, increaseContrast, theme }: SidebarConditions,
): boolean {
  if (!system || system.reduceTransparency || material === "solid") return false;

  return material === "translucent" || (!increaseContrast && theme === DEFAULT_THEME_ID);
}

export function useSidebarMaterial(
  { appearance, theme, darkTheme, sidebarMaterial }: Preferences,
  system: SystemAppearance | null,
): void {
  const increaseContrast = useMediaQuery("(prefers-contrast: more)");
  const translucent = isSidebarTranslucent(sidebarMaterial, {
    system,
    increaseContrast,
    theme: useActiveTheme({ appearance, theme, darkTheme }),
  });

  useEffect(() => {
    if (!tauriSystemAppearance.supported()) return;

    const { dataset } = document.documentElement;
    let active = true;

    if (!translucent) delete dataset.sidebarMaterial;

    void tauriSystemAppearance
      .applyToWindow(appearance === "system" ? null : appearance, translucent)
      .then(
        () => {
          if (active && translucent) dataset.sidebarMaterial = "translucent";
        },
        () => {
          if (active) delete dataset.sidebarMaterial;
        },
      );

    return () => {
      active = false;
    };
  }, [appearance, translucent]);
}
