import { useRef } from "react";
import type { CSSProperties, ReactNode } from "react";

import { SETTINGS_WIDTH, SIDEBAR_WIDTH } from "./sidebarLayout";
import type { SidebarLayoutController } from "./useSidebarLayout";
import { useKeyboardInset } from "./useKeyboardInset";
import { useWindowActive } from "./useWindowActive";
import { isNativeMacOS } from "../../platform/tauri/nativePlatform";
import { PanelLeftClose } from "lucide-react";
import { IconButton, ResizeHandle } from "../../design-system/components";
import "./AppShell.css";
import "./AppShellWindow.css";

interface AppShellProps {
  sidebar?: ReactNode;
  sidebarLayout?: SidebarLayoutController;
  sidebarResizeDisabled?: boolean;
  sidebarWorkspace?: boolean;
  toolbar?: ReactNode;
  statusbar?: ReactNode;
  statusbarActive?: boolean;
  page?: ReactNode;
  mobileNavigation?: ReactNode;
  children: ReactNode;
  sidebarToggleDisabled?: boolean;
  sidebarToggleHint?: string;
  sidebarPosition?: "left" | "right";
}

export function AppShell({
  sidebar,
  sidebarLayout,
  sidebarResizeDisabled,
  sidebarWorkspace = false,
  toolbar,
  statusbar,
  statusbarActive = false,
  page,
  mobileNavigation,
  children,
  sidebarToggleDisabled = false,
  sidebarToggleHint,
  sidebarPosition = "left",
}: AppShellProps) {
  const shellRef = useRef<HTMLDivElement>(null);

  useKeyboardInset();

  const windowActive = useWindowActive();

  const sidebarVisible = sidebar != null && !sidebarLayout?.layout.collapsed;
  const nativeMacOS = isNativeMacOS();
  const sidebarWindowControls = nativeMacOS && sidebarPosition === "left";

  function handleSidebarCollapse() {
    sidebarLayout?.toggle(() =>
      requestAnimationFrame(() => {
        shellRef.current
          ?.querySelector<HTMLButtonElement>(".calendar-toolbar__sidebar-toggle")
          ?.focus();
      }),
    );
  }

  return (
    <div
      data-native-macos={nativeMacOS}
      data-window-active={windowActive}
      ref={shellRef}
      className="app-shell bg-background text-primary"
      data-sidebar-visible={sidebarVisible}
      data-sidebar-position={sidebarPosition}
      data-sidebar-workspace={sidebarWorkspace}
      style={
        sidebarLayout
          ? ({
              "--sidebar-width": `${sidebarLayout.layout.width}px`,
              "--settings-width": `${sidebarLayout.layout.workspaceWidth}px`,
            } as CSSProperties)
          : undefined
      }
    >
      {sidebar && (
        <aside
          id="app-sidebar"
          data-keyboard-region="sidebar"
          data-collapsed={!sidebarVisible}
          className="app-shell__sidebar min-h-0 min-w-0 flex-col bg-surface-muted"
          aria-label="Sidebar"
          aria-hidden={!sidebarVisible}
          inert={!sidebarVisible}
        >
          {sidebarWindowControls && (
            <div className="app-shell__window-controls">
              <div className="app-shell__window-drag" data-tauri-drag-region aria-hidden="true" />

              {sidebarLayout && (
                <IconButton
                  icon={PanelLeftClose}
                  size="compact"
                  aria-label="Hide sidebar"
                  aria-expanded={true}
                  aria-controls="app-sidebar"
                  title={`Hide sidebar${sidebarToggleHint ? ` (${sidebarToggleHint})` : ""}`}
                  disabled={sidebarToggleDisabled}
                  onClick={handleSidebarCollapse}
                />
              )}
            </div>
          )}

          <div className="app-shell__sidebar-content">{sidebar}</div>

          {sidebarLayout && (
            <ResizeHandle
              key={sidebarWorkspace ? "settings" : "sidebar"}
              className="app-shell__sidebar-resize"
              label={sidebarWorkspace ? "Resize settings" : "Resize sidebar"}
              controls="app-sidebar"
              shellRef={shellRef}
              width={
                sidebarWorkspace ? sidebarLayout.layout.workspaceWidth : sidebarLayout.layout.width
              }
              limits={sidebarWorkspace ? SETTINGS_WIDTH : SIDEBAR_WIDTH}
              property={sidebarWorkspace ? "--settings-width" : "--sidebar-width"}
              disabled={sidebarResizeDisabled}
              onResize={sidebarWorkspace ? sidebarLayout.setSettingsWidth : sidebarLayout.setWidth}
              onResizingChange={sidebarLayout.setResizing}
            />
          )}
        </aside>
      )}

      <div className="app-shell__workspace" data-mobile-navigation={mobileNavigation != null}>
        {nativeMacOS && !toolbar && !sidebarWindowControls && (
          <div className="app-shell__drag-strip" data-tauri-drag-region aria-hidden="true" />
        )}

        {toolbar && (
          <header
            data-keyboard-region="toolbar"
            className="app-shell__toolbar flex min-h-[var(--toolbar-height)] items-center bg-background px-3 py-1 min-[769px]:px-4"
            inert={page != null}
          >
            {toolbar}
          </header>
        )}

        <main
          id="main-content"
          data-keyboard-region="workspace"
          tabIndex={-1}
          className="app-shell__main calendar-type relative flex flex-col outline-none"
          inert={page != null}
        >
          {children}
        </main>

        {statusbar && (
          <footer
            className="app-shell__statusbar min-h-[var(--statusbar-height)] items-center justify-between bg-surface-muted px-3 text-xs text-secondary"
            data-active={statusbarActive}
            inert={page != null}
          >
            {statusbar}
          </footer>
        )}

        {page != null && <div className="app-shell__page bg-background">{page}</div>}

        {mobileNavigation && (
          <nav
            className="app-shell__mobile-navigation flex min-h-[52px] items-center justify-around border-t border-border bg-background min-[769px]:hidden"
            aria-label="Mobile navigation"
          >
            {mobileNavigation}
          </nav>
        )}
      </div>
    </div>
  );
}
