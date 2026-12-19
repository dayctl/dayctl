import * as Popover from "@radix-ui/react-popover";
import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { PopoverContentProps } from "@radix-ui/react-popover";

import { Button, handlePrimaryAction, usePrimaryActionHint } from "../../design-system/components";
import type { ConflictResolution, SyncConflict } from "./account.types";
import type { ConflictRepository } from "./conflictRepository";
import {
  ConflictDifferences,
  ConflictHeading,
  ResolutionChoiceList,
  choices,
} from "./syncConflictPresentation";
import { confirmationText, seriesText } from "./syncConflictText";

export function SyncConflictInspector({
  conflict,
  anchor,
  repository,
  onClose,
  onQueued,
  onUpdated,
  onCompleted,
  onCloseAutoFocus,
  onRefresh,
}: {
  conflict: SyncConflict;
  anchor: HTMLElement | null;
  repository: ConflictRepository;
  onClose: () => void;
  onQueued: () => void;
  onUpdated: (conflict: SyncConflict) => void;
  onCompleted: () => void;
  onCloseAutoFocus: PopoverContentProps["onCloseAutoFocus"];
  onRefresh: () => Promise<void>;
}) {
  const [selection, setSelection] = useState<{
    revision: string;
    choice: ConflictResolution | null;
    focused: ConflictResolution | null;
  } | null>(null);
  const choice = selection?.revision === conflict.summary.revision ? selection.choice : null;
  const focusedChoice =
    selection?.revision === conflict.summary.revision ? selection.focused : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);
  const content = useRef<HTMLDivElement>(null);
  const primaryHint = usePrimaryActionHint();
  const virtualAnchor = useRef({
    getBoundingClientRect: () => anchor?.getBoundingClientRect() ?? new DOMRect(),
  });
  const options = choices(conflict);

  function select(choice: ConflictResolution | null, focused = choice) {
    setSelection({ revision: conflict.summary.revision, choice, focused });
  }

  async function resolve() {
    if (!choice || busyRef.current || !options.includes(choice)) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await repository.resolve(
        conflict.summary.id,
        conflict.summary.revision,
        choice,
      );
      if (result.queued) onQueued();
      else onCompleted();
      select(null, null);
      await onRefresh();
    } catch (reason) {
      select(null, null);
      setError(reason instanceof Error ? reason.message : "Unable to resolve this conflict.");
      try {
        onUpdated(await repository.get(conflict.summary.id));
      } catch {
        setError("This conflict is no longer available.");
      }
      await onRefresh();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" && event.repeat) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (handlePrimaryAction(event)) return;
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    const buttons = [
      ...(content.current?.querySelectorAll<HTMLButtonElement>("button[data-choice]") ?? []),
    ];
    if (!buttons.length) return;
    event.preventDefault();
    event.stopPropagation();
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = index < 0 ? 0 : (index + step + buttons.length) % buttons.length;
    const button = buttons[next];
    button?.focus({ preventScroll: true });
    if (button?.dataset.choice) select(button.dataset.choice as ConflictResolution);
  }

  return (
    <Popover.Root
      open
      modal
      onOpenChange={(open) => {
        if (!open && !busyRef.current) onClose();
      }}
    >
      <Popover.Anchor virtualRef={virtualAnchor} />
      <Popover.Portal>
        <Popover.Content
          ref={content}
          role="dialog"
          aria-label="Resolve synchronization conflict"
          className="ds-popover w-[min(22rem,calc(100vw-16px))] p-3"
          side="left"
          align="start"
          sideOffset={8}
          collisionPadding={8}
          data-keyboard-ignore
          onKeyDownCapture={handleKeyDown}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (
              content.current?.querySelector<HTMLButtonElement>("button[data-choice]") ??
              content.current
            )?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={onCloseAutoFocus}
        >
          <ConflictHeading conflict={conflict} busy={busy} onClose={onClose} />
          <ConflictDifferences conflict={conflict} />
          {conflict.summary.state !== "open" && (
            <p role="status" className="m-0 mt-2 text-xs text-secondary">
              {conflict.summary.state === "queued"
                ? "Resolution queued; waiting for the calendar provider."
                : conflict.summary.state === "completed"
                  ? "Resolution completed and confirmed by the calendar provider."
                  : "Resolution failed. Retry when the account is available."}
            </p>
          )}
          {conflict.seriesScope && (
            <p className="m-0 mt-2 text-xs text-secondary">{seriesText(conflict)}</p>
          )}
          {choice && (
            <p className="m-0 mt-2 text-xs text-secondary">{confirmationText(choice, conflict)}</p>
          )}
          {error && (
            <p role="alert" className="m-0 mt-2 break-words text-xs text-danger">
              {error}
            </p>
          )}
          <ResolutionChoiceList
            options={options}
            choice={choice}
            focusedChoice={focusedChoice}
            busy={busy}
            primaryHint={primaryHint}
            onFocus={(option) => select(choice, option)}
            onChoose={(option) => select(option)}
          />
          <div className="mt-3 flex justify-end">
            <Button
              size="compact"
              variant="accent"
              primary
              disabled={!choice || busy || options.length === 0}
              aria-busy={busy}
              onClick={() => void resolve()}
            >
              {busy ? "Applying…" : "Apply"}
            </Button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
