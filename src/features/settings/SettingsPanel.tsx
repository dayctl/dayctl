import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
import { revealSettingsTarget } from "./search/revealSettingsTarget";
import { useSettingsSections } from "./hooks/useSettingsSections";
import type { SettingsSectionId } from "./settingsSections";
import { SettingsSearchView } from "./search/SettingsSearchView";
import type { SettingsSearchResult } from "./search/settingsSearch.types";
import { KEYMAP_TARGET_EVENT } from "./components/SettingsKeyboard/keymapEdits";

import {
  SETTINGS_NAVIGATION_WIDTH,
  useSettingsNavigationWidth,
} from "./useSettingsNavigationWidth";

import "./SettingsPanel.css";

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
  const targetId = useRef<string | null>(null);
  const keymapTarget = useRef<SettingsSearchResult["keymap"]>(undefined);
  const [targetRequest, setTargetRequest] = useState(0);
  const updates = useUpdates();
  const sections = useSettingsSections();
  const current = sections.find((item) => item.id === requested) ?? sections[0];
  const section = current.id;
  const scope = `${section}:${navigationRevision ?? 0}`;
  const subpage = subpageState.scope === scope ? subpageState.page : null;

  useEffect(() => {
    const keymap = keymapTarget.current;
    if (keymap) {
      keymapTarget.current = undefined;
      window.dispatchEvent(new CustomEvent(KEYMAP_TARGET_EVENT, { detail: keymap }));
      return;
    }
    const id = targetId.current;
    if (!id) return;
    targetId.current = null;
    const target = document.getElementById(id);
    if (!target) return;
    return revealSettingsTarget(target);
  }, [targetRequest]);

  useEffect(() => {
    const opener = document.activeElement;
    const navigation = navigationRef.current;
    if (!navigation?.closest(".settings-panel")?.contains(opener)) {
      navigation
        ?.querySelector<HTMLElement>('[aria-current="page"]')
        ?.focus({ preventScroll: true, focusVisible: false });
    }

    return () => {
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, []);

  useLayoutEffect(() => {
    const navigation = navigationRef.current;
    const content = contentRef.current;
    if (!navigation || !content) return;
    if (detailOpen && getComputedStyle(navigation).display === "none") {
      content.querySelector<HTMLButtonElement>(".settings-panel__back")?.focus();
    } else if (!detailOpen && getComputedStyle(content).display === "none") {
      navigation.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus();
    }
  }, [detailOpen]);

  function setSubpage(page: Subpage) {
    setEnter(page ? "forward" : "back");
    setSubpageState({ scope, page });
  }

  function openResult(result: SettingsSearchResult) {
    keymapTarget.current = result.keymap;
    targetId.current = result.keymap ? null : result.id;
    setTargetRequest((request) => request + 1);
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
