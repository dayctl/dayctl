import { useState } from "react";
import type { FormEvent } from "react";

import { Button, Dialog, Input } from "../../../../design-system/components";
import { TASK_TAG_LIMIT, isTaskTag } from "../../utils/taskValidation";

interface TaskRenameTagDialogProps {
  tag: string;
  onSave: (next: string) => Promise<void>;
  onClose: () => void;
}

export function TaskRenameTagDialog({ tag, onSave, onClose }: TaskRenameTagDialogProps) {
  const [name, setName] = useState(tag);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next = name.trim().replace(/^#/, "");
    if (!isTaskTag(next)) return setError("A tag cannot be empty or contain spaces or commas.");

    try {
      await onSave(next);
      onClose();
    } catch {
      setError("The tag could not be renamed.");
    }
  }

  return (
    <Dialog
      open
      title="Rename tag"
      description="Every task with this tag changes. Renaming to an existing tag joins them. This cannot be undone."
      showCloseButton={false}
      onOpenChange={(open) => !open && onClose()}
    >
      <form className="grid gap-4" onSubmit={(event) => void submit(event)}>
        <Input
          autoFocus
          aria-label="Tag name"
          value={name}
          maxLength={TASK_TAG_LIMIT}
          aria-invalid={error !== null || undefined}
          onChange={(event) => setName(event.target.value)}
        />
        {error && (
          <p className="m-0 text-sm text-danger" role="alert">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="accent" primary>
            Rename
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
