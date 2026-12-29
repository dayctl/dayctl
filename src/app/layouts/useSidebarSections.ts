import { useState } from "react";
import type { RefObject } from "react";
import { flushSync } from "react-dom";

import { preserveScroll } from "../../shared/interactions/preserveScroll";
import { useSortable } from "../../shared/interactions/useSortable";
import { usePreferences } from "../preferences/PreferencesProvider";
import {
  moveVisibleSection,
  SECTION_LABELS,
  WORKSPACE_SECTIONS,
} from "../preferences/sidebarSections";
import type { WorkspaceId } from "../workspace/workspace.types";

export function useSidebarSections(
  workspace: WorkspaceId,
  container: RefObject<HTMLElement | null>,
) {
  const { preferences, update } = usePreferences();
  const [announcement, setAnnouncement] = useState("");
  const { preference } = WORKSPACE_SECTIONS[workspace];
  const sections = preferences[preference];
  const visible = sections.filter((section) => section.visible);

  function moveSection(id: string, index: number) {
    const section = visible.find((entry) => entry.id === id);
    if (!section || index < 0 || index >= visible.length) return;

    const change = () => update({ [preference]: moveVisibleSection(sections, section.id, index) });
    if (container.current) preserveScroll(container.current, () => flushSync(change));
    else change();
    setAnnouncement(
      `${SECTION_LABELS[section.id]} moved to position ${index + 1} of ${visible.length}`,
    );
  }

  useSortable(container, moveSection);

  return { visible, moveSection, announcement };
}
