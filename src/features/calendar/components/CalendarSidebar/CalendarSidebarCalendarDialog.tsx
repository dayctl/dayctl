import { useState } from "react";
import type { DialogContentProps } from "@radix-ui/react-dialog";
import { Button, Dialog, Input } from "../../../../design-system/components";
import type { Calendar } from "../../../calendars/calendar.types";
import { canRenameCalendar } from "../../../calendars/calendarRename";

interface CalendarSidebarCalendarDialogProps {
  calendar: Calendar | null;
  open: boolean;
  deleting: boolean;
  eventCount: number | null;
  onOpenChange: (open: boolean) => void;
  onSave: (name: string, color: string) => Promise<boolean>;
  onDelete: () => Promise<boolean>;
  onCloseAutoFocus?: DialogContentProps["onCloseAutoFocus"];
}

export function CalendarSidebarCalendarDialog({
  calendar,
  open,
  deleting,
  eventCount,
  onOpenChange,
  onSave,
  onDelete,
  onCloseAutoFocus,
}: CalendarSidebarCalendarDialogProps) {
  const [name, setName] = useState(calendar && !deleting ? calendar.name : "");
  const [color, setColor] = useState(calendar && !deleting ? calendar.color : "#64748b");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const editing = calendar !== null && !deleting;
  const renamable = calendar === null || canRenameCalendar(calendar);

  async function save() {
    if (busy) return;
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 80) {
      setError("Enter a name between 1 and 80 characters.");
      return;
    }
    setBusy(true);
    const saved = await onSave(trimmed, color);
    setBusy(false);
    if (saved) onOpenChange(false);
    else setError("Unable to save this calendar.");
  }

  async function remove() {
    if (busy) return;
    setBusy(true);
    const removed = await onDelete();
    setBusy(false);
    if (removed) onOpenChange(false);
    else setError("Unable to delete this calendar.");
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={deleting ? "Delete calendar?" : editing ? "Edit calendar" : "New calendar"}
      description={
        deleting
          ? `This removes the local calendar${eventCount === null ? " and its events" : eventCount ? ` and its ${eventCount} event${eventCount === 1 ? "" : "s"}` : ""} from this Mac. Google calendars are never deleted here.`
          : calendar && calendar.source !== "local"
            ? calendar.renameScope === "personal"
              ? "This name is only yours. The calendar keeps its name for everyone else."
              : renamable
                ? "Renaming changes the calendar name on the server."
                : "Choose a local display color for this account calendar."
            : "Choose a name and display color for this local calendar."
      }
      showCloseButton={false}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      {deleting ? null : (
        <div className="grid gap-3">
          <label className="grid gap-1 text-sm text-secondary">
            Calendar name
            <Input
              value={name}
              maxLength={80}
              disabled={!renamable}
              onChange={(event) => setName(event.target.value)}
            />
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
        </div>
      )}
      {editing && calendar.renamePending && (
        <p className="mt-3 text-sm text-secondary">Rename waiting to sync.</p>
      )}
      {editing && calendar.renameFailed && (
        <p className="mt-3 text-sm text-danger">The last rename was not accepted.</p>
      )}
      {error && (
        <p className="mt-3 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="neutral" disabled={busy} onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button
          variant={deleting ? "danger" : "accent"}
          disabled={busy}
          primary
          onClick={() => void (deleting ? remove() : save())}
        >
          {deleting ? "Delete" : calendar ? "Save" : "Create"}
        </Button>
      </div>
    </Dialog>
  );
}
