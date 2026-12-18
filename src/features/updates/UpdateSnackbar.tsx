import { ArrowDownCircle, CheckCircle, X } from "lucide-react";

import { useUpdates } from "../../app/updates/useUpdates";
import { Button, Dialog, IconButton } from "../../design-system/components";
import { useState } from "react";
import { getSafeReleaseNotes } from "./releaseNotes";

import "./UpdateSnackbar.css";
import { getUpdatePercentage, getUpdateStatusLabel } from "../../app/updates/updatePresentation";

export function UpdateSnackbar() {
  const [notesOpen, setNotesOpen] = useState(false);
  const { supported, state, dismissed, dismiss, download, install } = useUpdates();

  if (!supported || dismissed || !("update" in state) || state.update.kind === "patch") {
    return null;
  }

  if (state.status !== "available" && state.status !== "downloading" && state.status !== "ready") {
    return null;
  }

  const available = state.status === "available";
  const downloading = state.status === "downloading";

  const percentage = downloading ? getUpdatePercentage(state.progress) : null;

  const Icon = state.status === "ready" ? CheckCircle : ArrowDownCircle;
  const notes = available ? getSafeReleaseNotes(state.update.notes) : null;

  return (
    <aside className="update-snackbar ds-popover" aria-label="Application update">
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 size-5 shrink-0 text-secondary" aria-hidden="true" />

        <div className="min-w-0 flex-1" role="status" aria-live="polite">
          <p className="m-0 text-sm font-medium text-primary">
            {available
              ? `dayctl ${state.update.version} is available`
              : state.status === "ready"
                ? "Update downloaded"
                : "Downloading update"}
          </p>

          <p className="mt-1 mb-0 text-xs text-secondary">
            {available
              ? "A new version is available to download."
              : downloading
                ? "You can continue using dayctl."
                : "The update is ready for installation."}
          </p>
        </div>

        <IconButton
          icon={X}
          aria-label="Dismiss update notification"
          onClick={dismiss}
          size="compact"
        />
      </div>

      {available && notes && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-secondary">Release notes available.</span>
          <Button size="compact" variant="quiet" onClick={() => setNotesOpen(true)}>
            What’s new
          </Button>
          <Dialog
            open={notesOpen}
            onOpenChange={setNotesOpen}
            title={`What’s new in ${state.update.version}`}
            description="Release notes"
          >
            <pre className="m-0 max-h-80 overflow-auto whitespace-pre-wrap break-words text-sm text-primary">
              {notes}
            </pre>
          </Dialog>
        </div>
      )}

      {downloading && (
        <div className="grid gap-1">
          <progress
            className="update-snackbar__progress"
            aria-label="Update download progress"
            max={100}
            value={percentage ?? undefined}
          />

          <span className="text-xs tabular-nums text-secondary">{getUpdateStatusLabel(state)}</span>
        </div>
      )}

      {available && (
        <div className="flex justify-end gap-2">
          <Button size="compact" variant="quiet" onClick={dismiss}>
            Later
          </Button>
          <Button size="compact" variant="accent" onClick={() => void download()}>
            Download
          </Button>
        </div>
      )}

      {state.status === "ready" && (
        <div className="flex justify-end gap-2">
          <Button size="compact" variant="quiet" onClick={dismiss}>
            Later
          </Button>
          <Button size="compact" variant="accent" onClick={() => void install()}>
            Install and restart
          </Button>
        </div>
      )}
    </aside>
  );
}
