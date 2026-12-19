import { useState } from "react";

import { Button, Dialog } from "../../../../design-system/components";
import {
  EventScopeOptions,
  firstAvailableScope,
} from "../../../events/components/EventOverlay/EventScopeOptions";
import { restoreEventFocus } from "../../../events/utils/eventAnchor";
import type { UnavailableScopes } from "../../../events/components/EventOverlay/EventScopeOptions";
import type { MutationScope } from "../../../events/event.types";

interface CalendarRescheduleScopeProps {
  unavailable: UnavailableScopes;
  onChoose: (scope: MutationScope) => void;
  onCancel: () => void;
}

export function CalendarRescheduleScope({
  unavailable,
  onChoose,
  onCancel,
}: CalendarRescheduleScopeProps) {
  const [scope, setScope] = useState(() => firstAvailableScope(unavailable));
  const [opener] = useState(() => document.activeElement);

  return (
    <Dialog
      open
      title="Change repeating event"
      description="Choose which events this change applies to."
      showCloseButton={false}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (opener instanceof HTMLElement && opener.isConnected && opener !== document.body) {
          opener.focus({ preventScroll: true });
        } else {
          restoreEventFocus(null);
        }
      }}
      onOpenChange={(open) => !open && onCancel()}
    >
      <div className="flex flex-col gap-4">
        <EventScopeOptions
          value={scope}
          unavailable={unavailable}
          disabled={false}
          onChange={setScope}
        />

        <div className="flex justify-end gap-2">
          <Button type="button" variant="quiet" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="accent"
            primary
            disabled={Boolean(unavailable[scope])}
            onClick={() => onChoose(scope)}
          >
            Save
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
