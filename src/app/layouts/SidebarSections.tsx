import { Fragment, useRef, useState } from "react";
import type { ReactNode } from "react";

import type { SidebarSectionId } from "../preferences/sidebarSections";
import type { WorkspaceId } from "../workspace/workspace.types";
import type { SidebarSectionMove } from "./SidebarSection";
import { SidebarSectionsMenu } from "./SidebarSectionsMenu";
import type { SidebarSectionsMenuState } from "./SidebarSectionsMenu";
import { useSidebarSections } from "./useSidebarSections";

export interface SidebarSectionsState {
  sections: Record<SidebarSectionId, boolean>;
  onToggleSection: (section: SidebarSectionId) => void;
}

interface SidebarSectionsProps extends SidebarSectionsState {
  workspace: WorkspaceId;
  label: string;
  renderSection: (id: SidebarSectionId, move: SidebarSectionMove) => ReactNode;
}

export function SidebarSections({
  workspace,
  label,
  sections,
  onToggleSection,
  renderSection,
}: SidebarSectionsProps) {
  const body = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<SidebarSectionsMenuState | null>(null);
  const { visible, moveSection, announcement } = useSidebarSections(workspace, body);

  return (
    <>
      <nav className="app-sidebar" aria-label={label}>
        <div
          ref={body}
          className="app-sidebar__body"
          onContextMenu={(event) => {
            if (event.target !== event.currentTarget) return;
            event.preventDefault();
            setMenu({
              position: { x: event.clientX, y: event.clientY },
              origin: event.currentTarget,
            });
          }}
        >
          {visible.map(({ id }, index) => (
            <Fragment key={id}>
              {renderSection(id, {
                id,
                index,
                to: moveSection,
                menu: (origin) => {
                  const { left, bottom } = origin.getBoundingClientRect();
                  setMenu({ position: { x: left, y: bottom }, origin, sectionId: id });
                },
              })}
            </Fragment>
          ))}
        </div>
        <p className="sr-only" aria-live="polite">
          {announcement}
        </p>
      </nav>
      <SidebarSectionsMenu
        workspace={workspace}
        state={menu}
        expanded={sections}
        onToggleSection={onToggleSection}
        onClose={() => setMenu(null)}
      />
    </>
  );
}
