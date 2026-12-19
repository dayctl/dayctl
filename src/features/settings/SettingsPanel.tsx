import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";

import { SidebarPanelHeader } from "../../app/layouts/SidebarPanelHeader";
import { useUpdates } from "../../app/updates/useUpdates";
import { IconButton } from "../../design-system/components";
import { tauriLoginItem } from "../../platform/tauri/loginItem";
import { tauriWindowRestore } from "../../platform/tauri/windowRestore";
import { SyncConflictsPanel } from "../accounts/SyncConflictsPanel";
import type { ConflictRepository } from "../accounts/conflictRepository";
import { ChangelogPanel } from "../changelog/ChangelogPanel";
import { SettingsPanelNavigation } from "./components/SettingsPanelNavigation";
import { SettingsPanelSection } from "./components/SettingsPanelSection";
import { revealSettingsTarget } from "./search/revealSettingsTarget";
import { SETTINGS_SECTIONS } from "./settingsSections";
import type { SettingsSectionId } from "./settingsSections";
import { SettingsSearchView } from "./search/SettingsSearchView";
import type { SettingsSearchResult } from "./search/settingsSearch.types";
import { KEYMAP_TARGET_EVENT } from "./components/SettingsKeyboard/keymapEdits";

import "./SettingsPanel.css";

interface SettingsPanelProps {
  section: SettingsSectionId;
  conflictRepository?: ConflictRepository;
  onSectionChange: (section: SettingsSectionId) => void;
  onBack: () => void;
  detailOpen: boolean;
  navigationRevision?: number;
  onDetailOpenChange: (open: boolean) => void;
}

type Subpage = { id: "changelog" } | { id: "conflicts"; accountId: string } | null;

export function SettingsPanel({
  section,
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
  const contentRef = useRef<HTMLDivElement>(null);
  const targetId = useRef<string | null>(null);
  const keymapTarget = useRef<SettingsSearchResult["keymap"]>(undefined);
  const [targetRequest, setTargetRequest] = useState(0);
  const updates = useUpdates();
  const scope = `${section}:${navigationRevision ?? 0}`;
  const subpage = subpageState.scope === scope ? subpageState.page : null;
  const title = SETTINGS_SECTIONS.find((item) => item.id === section)?.label;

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
        ?.focus({ preventScroll: true });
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
    setSubpageState({ scope, page });
  }

  function openResult(result: SettingsSearchResult) {
    keymapTarget.current = result.keymap;
    targetId.current = result.keymap ? null : result.id;
    setTargetRequest((request) => request + 1);
    setSubpageState({ scope: `${result.section}:${navigationRevision ?? 0}`, page: null });
    onSectionChange(result.section);
    onDetailOpenChange(true);
  }

  function select(next: SettingsSectionId) {
    setSubpage(null);
    onSectionChange(next);
    onDetailOpenChange(true);
  }

  return (
    <section
      className="settings-panel"
      aria-label="Settings"
      data-view={detailOpen ? "detail" : "list"}
      data-keyboard-isolated
    >
      <div className="settings-panel__header">
        <SidebarPanelHeader title="Settings" backLabel="Back to calendar" onBack={onBack} />
      </div>

      <SettingsSearchView
        key={scope}
        updatesSupported={updates.supported}
        launchAtLoginSupported={tauriLoginItem.supported()}
        restoreWindowSupported={tauriWindowRestore.supported()}
        onSelect={openResult}
        onEmptyEscape={onBack}
      />

      <div className="settings-panel__columns">
        <SettingsPanelNavigation
          ref={navigationRef}
          active={section}
          updatesSupported={updates.supported}
          onSelect={select}
        />

        <div ref={contentRef} className="settings-panel__content">
          {subpage?.id === "changelog" ? (
            <ChangelogPanel onBack={() => setSubpage(null)} />
          ) : subpage?.id === "conflicts" ? (
            conflictRepository ? (
              <SyncConflictsPanel
                repository={conflictRepository}
                accountId={subpage.accountId}
                onBack={() => setSubpage(null)}
              />
            ) : (
              <section className="min-w-0 flex-1">
                <SidebarPanelHeader
                  title="Synchronization issues"
                  backLabel="Back to accounts"
                  onBack={() => setSubpage(null)}
                />
                <p className="px-4 text-xs text-secondary">
                  Synchronization issues are unavailable in this build.
                </p>
              </section>
            )
          ) : (
            <>
              <header className="settings-panel__heading">
                <IconButton
                  icon={ArrowLeft}
                  size="compact"
                  className="settings-panel__back"
                  aria-label="Back to settings"
                  title="Back to settings"
                  onClick={() => onDetailOpenChange(false)}
                />
                <h3 className="m-0 min-w-0 truncate text-lg font-semibold text-primary">{title}</h3>
              </header>
              <div key={section} className="settings-panel__body">
                <SettingsPanelSection
                  section={section}
                  onOpenChangelog={() => setSubpage({ id: "changelog" })}
                  onReviewConflicts={(accountId) => setSubpage({ id: "conflicts", accountId })}
                />
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
