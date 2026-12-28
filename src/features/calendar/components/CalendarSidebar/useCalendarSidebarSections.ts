import { useState } from "react";
import type { RefObject } from "react";
import { flushSync } from "react-dom";

import { usePreferences } from "../../../../app/preferences/PreferencesProvider";
import {
  moveVisibleSidebarSection,
  SECTION_LABELS,
} from "../../../../app/preferences/sidebarSections";
import { preserveScroll } from "../../../../shared/interactions/preserveScroll";
import { useSortable } from "../../../../shared/interactions/useSortable";

export function useCalendarSidebarSections(container: RefObject<HTMLElement | null>) {
  const { preferences, update } = usePreferences();
  const [announcement, setAnnouncement] = useState("");
  const visibleSections = preferences.sidebarSections.filter((section) => section.visible);

  function moveSection(id: string, index: number) {
    const section = visibleSections.find((entry) => entry.id === id);
    if (!section || index < 0 || index >= visibleSections.length) return;
    const change = () =>
      update({
        sidebarSections: moveVisibleSidebarSection(preferences.sidebarSections, section.id, index),
      });
    if (container.current) preserveScroll(container.current, () => flushSync(change));
    else change();
    setAnnouncement(
      `${SECTION_LABELS[section.id]} moved to position ${index + 1} of ${visibleSections.length}`,
    );
  }

  useSortable(container, moveSection);

  return { visibleSections, moveSection, announcement };
}
