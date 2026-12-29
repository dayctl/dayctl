import { useCallback, useEffect, useRef, useState } from "react";

import { clampPanelWidth } from "../../design-system/components/resizeLimits";
import {
  loadSidebarLayout,
  saveSidebarLayout,
  SETTINGS_WIDTH,
  SIDEBAR_WIDTH,
} from "./sidebarLayout";

import { tauriSettingsWindow } from "../../platform/tauri/settingsWindow";
import type { SidebarSectionId } from "../preferences/sidebarSections";
import type { SettingsSectionId } from "../../features/settings/settingsSections";

export type SidebarPanel = "workspace" | "settings";

export type OpenSidebarPanel = (panel: SidebarPanel, section?: SettingsSectionId) => void;

export function useSidebarLayout(compact = false) {
  const [layout, setLayout] = useState(loadSidebarLayout);

  const [panel, setPanel] = useState<SidebarPanel>("workspace");
  const [settingsSection, setSettingsSection] = useState<SettingsSectionId>("general");
  const [settingsDetailOpen, setSettingsDetailOpen] = useState(false);
  const [settingsNavigationRevision, setSettingsNavigationRevision] = useState(0);
  const resizingRef = useRef(false);

  const setResizing = useCallback((active: boolean) => {
    resizingRef.current = active;
  }, []);

  const isResizing = useCallback(() => resizingRef.current, []);

  const showPanel = useCallback<OpenSidebarPanel>(
    (next, section) => {
      if (resizingRef.current) {
        return;
      }

      if (next === "settings") {
        if (section !== undefined) {
          setSettingsSection(section);
          setSettingsNavigationRevision((revision) => revision + 1);
        }

        setSettingsDetailOpen(section !== undefined);
      }

      setPanel(next);

      if (!compact) {
        setLayout((current) => (current.collapsed ? { ...current, collapsed: false } : current));
      }
    },
    [compact],
  );

  const openPanel = useCallback<OpenSidebarPanel>(
    (next, section) => {
      if (next !== "settings" || !tauriSettingsWindow.supported()) return showPanel(next, section);

      void tauriSettingsWindow.open(section).catch(() => showPanel(next, section));
    },
    [showPanel],
  );

  const closePanel = useCallback(() => {
    if (!resizingRef.current) {
      setPanel("workspace");
    }
  }, []);

  useEffect(() => {
    saveSidebarLayout(layout);
  }, [layout]);

  const toggle = useCallback((after?: () => void) => {
    if (resizingRef.current) {
      return;
    }

    setLayout((current) => ({
      ...current,
      collapsed: !current.collapsed,
    }));
    after?.();
  }, []);

  const setWidth = useCallback((width: number) => {
    setLayout((current) => {
      const next = clampPanelWidth(width, SIDEBAR_WIDTH);

      return current.width === next ? current : { ...current, width: next };
    });
  }, []);

  const setSettingsWidth = useCallback((width: number) => {
    setLayout((current) => {
      const next = clampPanelWidth(width, SETTINGS_WIDTH);

      return current.workspaceWidth === next ? current : { ...current, workspaceWidth: next };
    });
  }, []);

  const toggleSection = useCallback((section: SidebarSectionId) => {
    setLayout((current) => ({
      ...current,
      sections: {
        ...current.sections,
        [section]: !current.sections[section],
      },
    }));
  }, []);

  const toggleCalendarGroup = useCallback((id: string) => {
    setLayout((current) => {
      const collapsed = current.collapsedCalendarGroups.includes(id);

      return {
        ...current,
        collapsedCalendarGroups: collapsed
          ? current.collapsedCalendarGroups.filter((groupId) => groupId !== id)
          : [...current.collapsedCalendarGroups, id],
      };
    });
  }, []);

  return {
    layout,
    panel,
    settingsSection,
    setSettingsSection,
    isResizing,
    setResizing,
    toggle,
    setWidth,
    setSettingsWidth,
    toggleSection,
    toggleCalendarGroup,
    openPanel,
    closePanel,
    settingsDetailOpen,
    setSettingsDetailOpen,
    settingsNavigationRevision,
  };
}

export type SidebarLayoutController = ReturnType<typeof useSidebarLayout>;
