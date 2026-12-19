import { useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { Button, handlePrimaryAction } from "../../../../design-system/components";
import type { MutationScope } from "../../event.types";
import { EventScopeOptions, firstAvailableScope } from "./EventScopeOptions";
import type { UnavailableScopes } from "./EventScopeOptions";

interface EventEditorScopeProps {
  unavailable: UnavailableScopes;
  orphaned: boolean;
  saving: boolean;
  onConfirm: (scope: MutationScope) => void;
  onBack: () => void;
  onScopeChange: () => void;
}

export function EventEditorScope({
  unavailable,
  orphaned,
  saving,
  onConfirm,
  onBack,
  onScopeChange,
}: EventEditorScopeProps) {
  const [scope, setScope] = useState(() => firstAvailableScope(unavailable));
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    ref.current?.querySelector<HTMLInputElement>("input:checked")?.focus({ preventScroll: true });
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" || event.key === "Tab") return;

    if (handlePrimaryAction(event)) return;

    event.stopPropagation();

    if (event.key === "Enter" && !event.nativeEvent.isComposing && !event.repeat) {
      event.preventDefault();

      if (!saving) onConfirm(scope);
    }
  }

  return (
    <div
      ref={ref}
      className="flex shrink-0 flex-col gap-2 border-t border-border p-3"
      role="group"
      aria-label="Apply changes to"
      data-event-scope
      onKeyDown={handleKeyDown}
    >
      <EventScopeOptions
        value={scope}
        unavailable={unavailable}
        disabled={saving}
        onChange={(next) => {
          setScope(next);
          onScopeChange();
        }}
      />

      {orphaned && (
        <p className="m-0 text-xs text-secondary" role="status">
          Some changed events no longer fit the new pattern. Saving removes them.
        </p>
      )}

      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="quiet" disabled={saving} onClick={onBack}>
          Back
        </Button>

        <Button
          type="button"
          variant="accent"
          primary
          disabled={saving}
          onClick={() => onConfirm(scope)}
        >
          {saving ? "Saving…" : orphaned ? "Save and remove" : "Save"}
        </Button>
      </div>
    </div>
  );
}
