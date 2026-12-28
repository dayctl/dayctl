import { useState } from "react";
import type { FormEvent } from "react";
import type { DialogContentProps } from "@radix-ui/react-dialog";

import { Button, Dialog, Input } from "../../../../design-system/components";
import type { UserCalendarGroup } from "../../../calendars/calendar.types";

type CalendarSidebarGroupDialogState =
  { mode: "create" } | { mode: "rename" | "delete"; group: UserCalendarGroup };

interface CalendarSidebarGroupDialogProps {
  state: CalendarSidebarGroupDialogState;
  error: string | null;
  onSubmit: (name: string) => Promise<boolean>;
  onClose: () => void;
  onCloseAutoFocus: DialogContentProps["onCloseAutoFocus"];
}

export function CalendarSidebarGroupDialog({
  state,
  error,
  onSubmit,
  onClose,
  onCloseAutoFocus,
}: CalendarSidebarGroupDialogProps) {
  const [name, setName] = useState(state.mode === "create" ? "" : state.group.name);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const deleting = state.mode === "delete";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    const saved = await onSubmit(name.trim());
    setBusy(false);
    if (saved) onClose();
    else setFailed(true);
  }

  return (
    <Dialog
      open
      title={
        deleting
          ? `Delete ${state.group.name}?`
          : state.mode === "rename"
            ? "Rename group"
            : "New group"
      }
      description={
        deleting
          ? "Its calendars and events stay. They move back under their accounts."
          : "A group can hold calendars from different accounts."
      }
      showCloseButton={false}
      onCloseAutoFocus={onCloseAutoFocus}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
        {!deleting && (
          <label className="grid gap-1 text-sm text-secondary">
            Group name
            <Input
              value={name}
              maxLength={80}
              required
              disabled={busy}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
        )}
        {failed && (
          <p className="m-0 text-sm text-danger" role="alert">
            {error ?? "Unable to change calendar groups."}
          </p>
        )}
        <div className="mt-2 flex justify-end gap-2">
          <Button disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant={deleting ? "danger" : "accent"} primary disabled={busy}>
            {deleting ? "Delete group" : state.mode === "rename" ? "Save" : "Create"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
