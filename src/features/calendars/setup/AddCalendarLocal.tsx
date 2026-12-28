import { useState } from "react";
import type { FormEvent } from "react";

import { Button, Input } from "../../../design-system/components";
import type { CalendarRepository } from "../calendarRepository";
import type { AddCalendarStepProps } from "./addCalendarStep.types";
import { AddCalendarFooter } from "./AddCalendarFooter";

interface AddCalendarLocalProps extends AddCalendarStepProps {
  repository: Pick<CalendarRepository, "createLocal">;
}

export function AddCalendarLocal({
  repository,
  onBusyChange,
  onBack,
  onClose,
}: AddCalendarLocalProps) {
  const [name, setName] = useState("");
  const [color, setColor] = useState("#64748b");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 80) {
      setError("Enter a name between 1 and 80 characters.");
      return;
    }
    setBusy(true);
    onBusyChange(true);
    const created = await repository.createLocal(trimmed, color).then(
      () => true,
      () => false,
    );
    onBusyChange(false);
    setBusy(false);
    if (created) onClose();
    else setError("Unable to add this calendar.");
  }

  return (
    <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
      <label className="grid gap-1 text-sm text-secondary">
        Calendar name
        <Input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
      </label>
      <label className="grid gap-1 text-sm text-secondary">
        Display color
        <Input
          aria-label="Calendar color"
          type="color"
          value={color}
          onChange={(event) => setColor(event.target.value)}
        />
      </label>
      <AddCalendarFooter busy={busy} error={error} onBack={onBack} onClose={onClose}>
        <Button type="submit" variant="accent" primary disabled={busy}>
          Create
        </Button>
      </AddCalendarFooter>
    </form>
  );
}
