import { useRef, useState } from "react";
import type { CSSProperties } from "react";
import { ArrowLeft } from "lucide-react";

import { SidebarPanelHeader } from "../../app/layouts/SidebarPanelHeader";
import { useUpdates } from "../../app/updates/useUpdates";
import { IconButton, ResizeHandle } from "../../design-system/components";
import { tauriLoginItem } from "../../platform/tauri/loginItem";
import { tauriWindowRestore } from "../../platform/tauri/windowRestore";
import type { ConflictRepository } from "../accounts/conflictRepository";
import { SettingsAdvancedToggle } from "./components/SettingsAdvancedToggle";
import { SettingsPanelNavigation } from "./components/SettingsPanelNavigation";
import { SettingsPanelSubpage } from "./components/SettingsPanelSubpage";
import type { SettingsSubpage } from "./components/SettingsPanelSubpage";
import { SettingsPanelSection } from "./components/SettingsPanelSection";
import { focusFirstControl, useSettingsPanelFocus } from "./hooks/useSettingsPanelFocus";
import { useSettingsTarget } from "./hooks/useSettingsTarget";
import { useSettingsSections } from "./hooks/useSettingsSections";
import type { SettingsSectionId } from "./settingsSections";
import { SettingsSearchView } from "./search/SettingsSearchView";
import type { SettingsSearchResult } from "./search/settingsSearch.types";

import {
  SETTINGS_NAVIGATION_WIDTH,
  useSettingsNavigationWidth,
} from "./useSettingsNavigationWidth";

import "./SettingsPanel.css";
import "./SettingsPanelContent.css";
import "./SettingsFields.css";
import "./SettingsActions.css";

interface SettingsPanelProps {
  section: SettingsSectionId;
  conflictRepository?: ConflictRepository;
  onSectionChange: (section: SettingsSectionId) => void;
  onBack?: () => void;
  detailOpen: boolean;
  navigationRevision?: number;
  onDetailOpenChange?: (open: boolean) => void;
}

type Subpage = SettingsSubpage | null;
type EnterDirection = "up" | "down" | "forward" | "back";

export function SettingsPanel({
  section: requested,
  conflictRepository,
  onSectionChange,
  onBack,
  detailOpen,
  navigationRevision,
  onDetailOpenChange,
}: SettingsPanelProps) {
  const [subpageState, setSubpageState] = useState<{ scope: string; page: Subpage }>({
    scope: "",
    page: null,
  });
  const navigationRef = useRef<HTMLElement>(null);
  const columnsRef = useRef<HTMLDivElement>(null);
  const [navigationWidth, setNavigationWidth] = useSettingsNavigationWidth();
  const [enter, setEnter] = useState<EnterDirection>("up");
  const contentRef = useRef<HTMLDivElement>(null);
  const requestTarget = useSettingsTarget();
  const updates = useUpdates();
  const sections = useSettingsSections();
  const current = sections.find((item) => item.id === requested) ?? sections[0];
  const section = current.id;
  const scope = `${section}:${navigationRevision ?? 0}`;
  const subpage = subpageState.scope === scope ? subpageState.page : null;

  useSettingsPanelFocus(navigationRef, contentRef, detailOpen);

  function setSubpage(page: Subpage) {
    setEnter(page ? "forward" : "back");
    setSubpageState({ scope, page });
  }

  function openResult(result: SettingsSearchResult) {
    requestTarget(result);
    setSubpageState({ scope: `${result.section}:${navigationRevision ?? 0}`, page: null });
    onSectionChange(result.section);
    onDetailOpenChange?.(true);
  }

  function select(next: SettingsSectionId) {
    const order = sections.map((item) => item.id);
    setSubpageState({ scope, page: null });
    setEnter(order.indexOf(next) < order.indexOf(section) ? "down" : "up");
    onSectionChange(next);
    onDetailOpenChange?.(true);
  }

  return (
    <section
      className="settings-panel"
      aria-label="Settings"
      data-view={detailOpen ? "detail" : "list"}
      data-keyboard-isolated
    >
      {onBack && (
        <div className="settings-panel__header">
          <SidebarPanelHeader title="Settings" backLabel="Close settings" onBack={onBack} close />
        </div>
      )}

      <div
        ref={columnsRef}
        className="settings-panel__columns"
        style={{ "--settings-navigation-width": `${navigationWidth}px` } as CSSProperties}
      >
        <div className="settings-panel__column">
          <SettingsSearchView
            resetKey={scope}
            updatesSupported={updates.supported}
            launchAtLoginSupported={tauriLoginItem.supported()}
            restoreWindowSupported={tauriWindowRestore.supported()}
            onSelect={openResult}
            onEmptyEscape={onBack}
          >
            <SettingsPanelNavigation
              ref={navigationRef}
              sections={sections}
              active={section}
              onSelect={select}
              onEnter={() => focusFirstControl(contentRef.current)}
            />
          </SettingsSearchView>
          <SettingsAdvancedToggle />
          <ResizeHandle
            className="settings-panel__resize"
            label="Resize settings navigation"
            shellRef={columnsRef}
            width={navigationWidth}
            limits={SETTINGS_NAVIGATION_WIDTH}
            property="--settings-navigation-width"
            onResize={setNavigationWidth}
          />
        </div>

        <div ref={contentRef} className="settings-panel__content">
          <div
            key={subpage?.id ?? section}
            className="settings-panel__page ds-enter"
            data-enter={enter}
            data-subpage={subpage !== null}
          >
            {subpage ? (
              <SettingsPanelSubpage
                subpage={subpage}
                conflictRepository={conflictRepository}
                onBack={() => setSubpage(null)}
              />
            ) : (
              <>
                <header className="settings-panel__heading">
                  <IconButton
                    icon={ArrowLeft}
                    size="compact"
                    className="settings-panel__back"
                    aria-label="Back to settings"
                    title="Back to settings"
                    onClick={() => onDetailOpenChange?.(false)}
                  />
                  <h3 className="settings-panel__title">{current.label}</h3>
                </header>
                <div className="settings-panel__body">
                  <SettingsPanelSection
                    section={section}
                    onOpenChangelog={() => setSubpage({ id: "changelog" })}
                    onOpenLicenses={() => setSubpage({ id: "licenses" })}
                    onReviewConflicts={(accountId) => setSubpage({ id: "conflicts", accountId })}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
