import { useEffect, useRef } from "react";

import { findLayoutPreset } from "./layoutPresets";
import type { SidebarLayoutController } from "./useSidebarLayout";
import type { LayoutPreset } from "../preferences/preferenceOptions";

export function useLayoutPresetSidebar(
  preset: LayoutPreset,
  sidebar: SidebarLayoutController,
  compact: boolean,
): void {
  const applied = useRef(preset);
  const controller = useRef(sidebar);

  useEffect(() => {
    controller.current = sidebar;
  }, [sidebar]);

  const panelOpen = sidebar.panel !== "workspace";

  useEffect(() => {
    if (compact || panelOpen || applied.current === preset) {
      return;
    }

    const definition = findLayoutPreset(preset);

    applied.current = preset;

    if (!definition) {
      return;
    }

    controller.current.setWidth(definition.sidebarWidth);

    if (controller.current.layout.collapsed !== definition.sidebarCollapsed) {
      controller.current.toggle();
    }
  }, [compact, panelOpen, preset]);
}
