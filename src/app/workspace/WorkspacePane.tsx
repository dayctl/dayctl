import { memo, useDeferredValue, useRef, useState } from "react";
import type { ReactNode } from "react";

import { usePaneFocus } from "./usePaneFocus";
import { useSkippedByTab } from "./useSkippedByTab";

import "./WorkspacePane.css";

interface WorkspacePaneProps {
  active: boolean;
  eager?: boolean;
  children: ReactNode;
}

const PausedWhileHidden = memo(
  function PausedWhileHidden({ children }: Pick<WorkspacePaneProps, "active" | "children">) {
    return children;
  },
  (_, next) => !next.active,
);

export function WorkspacePane({ active, eager = false, children }: WorkspacePaneProps) {
  const wasActive = useDeferredValue(active);
  const pane = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState(active || eager);
  if (active && !opened) setOpened(true);

  useSkippedByTab(pane, !active);
  usePaneFocus(pane, active && wasActive);

  return (
    <div ref={pane} className="workspace-pane" data-active={active} aria-hidden={!active}>
      {opened && <PausedWhileHidden active={active && wasActive}>{children}</PausedWhileHidden>}
    </div>
  );
}
