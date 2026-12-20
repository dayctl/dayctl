import { ArrowLeft, X } from "lucide-react";

import { IconButton } from "../../design-system/components";

interface SidebarPanelHeaderProps {
  title: string;
  backLabel: string;
  onBack: () => void;
  close?: boolean;
}

export function SidebarPanelHeader({ title, backLabel, onBack, close }: SidebarPanelHeaderProps) {
  const button = (
    <IconButton
      icon={close ? X : ArrowLeft}
      size="compact"
      aria-label={backLabel}
      title={backLabel}
      onClick={onBack}
    />
  );

  return (
    <header className="flex min-h-[var(--toolbar-height)] min-w-0 shrink-0 items-center gap-1.5 px-2">
      {!close && button}
      <h2 className="m-0 min-w-0 flex-1 truncate text-sm font-semibold text-primary">{title}</h2>
      {close && button}
    </header>
  );
}
