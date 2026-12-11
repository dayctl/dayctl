import { useState } from "react";

import { Button, Dialog } from "../../../../design-system/components";
import {
  EventScopeOptions,
  firstAvailableScope,
} from "../../../events/components/EventOverlay/EventScopeOptions";
import type { MutationScope } from "../../../events/event.types";

interface CalendarRescheduleScopeProps {
  onChoose: (scope: MutationScope) => void;
  onCancel: () => void;
}

export function CalendarRescheduleScope({ onChoose, onCancel }: CalendarRescheduleScopeProps) {
  const [scope, setScope] = useState(() => firstAvailableScope({}));

  return (
    <Dialog
      open
      title="Change repeating event"
      description="Choose which events this change applies to."
      showCloseButton={false}
      onOpenChange={(open) => !open && onCancel()}
    >
      <div className="flex flex-col gap-4">
        <EventScopeOptions value={scope} unavailable={{}} disabled={false} onChange={setScope} />

        <div className="flex justify-end gap-2">
          <Button type="button" variant="quiet" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" variant="accent" onClick={() => onChoose(scope)}>
            Save
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
