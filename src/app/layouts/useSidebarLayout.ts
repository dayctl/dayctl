import { useCallback, useEffect, useRef, useState } from "react";

import { clampSidebarWidth, loadSidebarLayout, saveSidebarLayout } from "./sidebarLayout";

import type { SidebarSection } from "./sidebarLayout";
import type { SettingsSectionId } from "../../features/settings/settingsSections";

export type SidebarPanel = "calendar" | "settings";

export type OpenSidebarPanel = (panel: SidebarPanel, section?: SettingsSectionId) => void;

export function useSidebarLayout(compact = false) {
  const [layout, setLayout] = useState(loadSidebarLayout);

  const [panel, setPanel] = useState<SidebarPanel>("calendar");
  const [settingsSection, setSettingsSection] = useState<SettingsSectionId>("general");
  const [settingsDetailOpen, setSettingsDetailOpen] = useState(false);
  const [settingsNavigationRevision, setSettingsNavigationRevision] = useState(0);
  const [resizing, setResizingState] = useState(false);
  const resizingRef = useRef(false);

  const setResizing = useCallback((active: boolean) => {
    resizingRef.current = active;
    setResizingState(active);
  }, []);

  const openPanel = useCallback<OpenSidebarPanel>(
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

  const closePanel = useCallback(() => {
    if (!resizingRef.current) {
      setPanel("calendar");
    }
  }, []);

  useEffect(() => {
    saveSidebarLayout(layout);
  }, [layout]);

  const toggle = useCallback(() => {
    if (resizingRef.current) {
      return;
    }

    setLayout((current) => ({
      ...current,
      collapsed: !current.collapsed,
    }));
  }, []);

  const setWidth = useCallback((width: number) => {
    setLayout((current) => {
      const next = clampSidebarWidth(width);

      return current.width === next ? current : { ...current, width: next };
    });
  }, []);

  const toggleSection = useCallback((section: SidebarSection) => {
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
    resizing,
    setResizing,
    toggle,
    setWidth,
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
