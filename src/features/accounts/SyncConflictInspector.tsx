import { useState } from "react";
import type { DialogContentProps } from "@radix-ui/react-dialog";
import { Button, Dialog } from "../../design-system/components";
import { useDateFormat } from "../../app/preferences/useDateFormat";
import { useTimeFormat } from "../../app/preferences/useTimeFormat";
import type { ConflictResolution, SyncConflict } from "./account.types";
import type { ConflictRepository } from "./conflictRepository";
import { ConflictEventVersion } from "./ConflictEventVersion";
import { formatEventTitle } from "../../shared/formatters";

export function SyncConflictInspector({
  conflict,
  repository,
  onClose,
  onQueued,
  onUpdated,
  onCompleted,
  onCloseAutoFocus,
  onRefresh,
}: {
  conflict: SyncConflict;
  repository: ConflictRepository;
  onClose: () => void;
  onQueued: () => void;
  onUpdated: (conflict: SyncConflict) => void;
  onCompleted: () => void;
  onCloseAutoFocus: DialogContentProps["onCloseAutoFocus"];
  onRefresh: () => Promise<void>;
}) {
  const [confirm, setConfirm] = useState<ConflictResolution | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dateFormat = useDateFormat();
  const timeFormat = useTimeFormat();

  async function resolve() {
    if (!confirm || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await repository.resolve(
        conflict.summary.id,
        conflict.summary.revision,
        confirm,
      );
      if (result.queued) onQueued();
      else onCompleted();
      setConfirm(null);
      await onRefresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to resolve this conflict.");
      try {
        onUpdated(await repository.get(conflict.summary.id));
      } catch {
        setError("This conflict is no longer available.");
      }
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onCloseAutoFocus={onCloseAutoFocus}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      title={formatEventTitle(conflict.summary.title)}
      description={`${conflict.summary.calendarName} · ${conflict.summary.accountEmail}`}
      showCloseButton={false}
    >
      <div className="grid min-w-0 gap-3 text-sm">
        <ConflictEventVersion
          label="Your version"
          event={conflict.local}
          deleted={conflict.localDeleted}
          dateFormat={dateFormat}
          timeFormat={timeFormat}
        />
        <ConflictEventVersion
          label="Remote version"
          event={conflict.remote}
          deleted={conflict.remoteDeleted}
          dateFormat={dateFormat}
          timeFormat={timeFormat}
        />
        {conflict.summary.state !== "open" && (
          <p role="status" className="m-0 text-xs text-secondary">
            {conflict.summary.state === "queued"
              ? "Resolution queued; waiting for the calendar provider."
              : conflict.summary.state === "completed"
                ? "Resolution completed and confirmed by the calendar provider."
                : "Resolution failed. Retry when the account is available."}
          </p>
        )}
        {conflict.seriesScope && (
          <p className="m-0 text-xs text-secondary">{seriesText(conflict)}</p>
        )}
        {confirm && (
          <p className="m-0 text-xs text-secondary">{confirmationText(confirm, conflict)}</p>
        )}
        {error && (
          <p role="alert" className="m-0 break-words text-xs text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {confirm ? (
            <>
              <Button
                size="compact"
                variant="quiet"
                disabled={busy}
                onClick={() => setConfirm(null)}
              >
                Cancel
              </Button>
              <Button
                size="compact"
                variant="accent"
                primary
                disabled={busy}
                onClick={() => void resolve()}
              >
                {busy ? "Resolving…" : "Confirm"}
              </Button>
            </>
          ) : conflict.summary.state === "failed" ? (
            <Button size="compact" variant="accent" onClick={() => setConfirm("retry")}>
              Retry resolution
            </Button>
          ) : (
            conflict.summary.state === "open" && (
              <>
                {conflict.canKeepLocal && (
                  <Button size="compact" onClick={() => setConfirm("keepLocal")}>
                    Keep my version
                  </Button>
                )}
                {conflict.canUseRemote && (
                  <Button size="compact" onClick={() => setConfirm("useRemote")}>
                    Use remote version
                  </Button>
                )}
                {conflict.canKeepBoth && (
                  <Button size="compact" onClick={() => setConfirm("keepBoth")}>
                    Keep both
                  </Button>
                )}
              </>
            )
          )}
        </div>
      </div>
    </Dialog>
  );
}

function seriesText({ seriesScope, partlyApplied }: SyncConflict): string {
  const affected =
    seriesScope === "following" ? "this and all following events" : "all events in the series";
  const copy = "It cannot be kept as a separate copy.";

  return partlyApplied
    ? `This change is for ${affected} and is only partly applied: the new series already exists in the provider. ${copy}`
    : `This change is for ${affected}. ${copy}`;
}

function confirmationText(
  resolution: ConflictResolution,
  { seriesScope, partlyApplied }: SyncConflict,
): string {
  if (seriesScope && resolution === "keepLocal") {
    return partlyApplied
      ? "This finishes the change using the series as it is now. Events already changed in the new series stay as they are."
      : "This applies your change to the series as it is now.";
  }

  if (partlyApplied && resolution === "useRemote") {
    return "This drops the rest of your change. What already reached the provider is not undone, so check for a duplicate series there.";
  }

  switch (resolution) {
    case "keepLocal":
      return "This will send your version to the calendar provider using the latest revision.";
    case "useRemote":
      return "This replaces your pending local version with the remote version.";
    case "keepBoth":
      return "This keeps the remote event and creates a separate copy of your version.";
    case "retry":
      return "This retries the already queued resolution without creating another event.";
  }
}
