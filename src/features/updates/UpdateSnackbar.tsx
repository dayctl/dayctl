import { useState } from "react";

import type { UpdateInfo, UpdateState } from "../../app/updates/update.types";
import { getUpdateFailureAdvice } from "../../app/updates/updateFailure";
import { getUpdatePercentage } from "../../app/updates/updatePresentation";
import { useUpdates } from "../../app/updates/useUpdates";
import { Button, Snackbar } from "../../design-system/components";
import { parseReleaseNotes } from "./releaseNotes";
import { UpdateWhatsNew } from "./UpdateWhatsNew";
import { useInstalledRelease } from "./useInstalledRelease";

import "./UpdateSnackbar.css";

function describeUpdate(
  state: UpdateState,
  { currentVersion, version, kind }: UpdateInfo,
  blocked: boolean,
): { title: string; detail?: string } {
  switch (state.status) {
    case "downloading": {
      const percentage = getUpdatePercentage(state.progress);

      return {
        title: `Downloading dayctl ${version}`,
        detail: percentage === null ? "Starting…" : `${percentage}%`,
      };
    }
    case "ready":
      return {
        title: `dayctl ${version} is ready to install`,
        detail: blocked
          ? "Finish what you are editing, then restart."
          : kind === "patch"
            ? "It is installed when you quit, or restart now."
            : "dayctl restarts to install it.",
      };
    case "installing":
      return { title: `Installing dayctl ${version}`, detail: "dayctl restarts when it is done." };
    case "installed":
      return state.activationPending
        ? { title: "Restart to finish updating", detail: "dayctl could not restart by itself." }
        : { title: "Restarting dayctl" };
    case "error":
      return {
        title: `dayctl ${version} could not be ${
          state.operation === "install" ? "installed" : "downloaded"
        }`,
        detail: `${getUpdateFailureAdvice(state.reason)} You are still using ${currentVersion}.`,
      };
    default:
      return { title: `dayctl ${version} is available`, detail: `You have ${currentVersion}.` };
  }
}

export function UpdateSnackbar() {
  const updates = useUpdates();
  const { state, noticeVisible, dismiss } = updates;
  const installed = useInstalledRelease();
  const [blocked, setBlocked] = useState(false);

  if (noticeVisible && "update" in state && state.update) {
    const { version } = state.update;
    const notes = parseReleaseNotes(state.update.notes);
    const text = describeUpdate(state, state.update, blocked);
    const waiting = state.status === "downloading" || state.status === "installing";
    const pending = state.status === "installed" && state.activationPending;

    return (
      <Snackbar
        {...text}
        label="Application update"
        urgent={state.status === "error"}
        onClose={state.status === "downloading" || state.status === "error" ? dismiss : undefined}
      >
        {!waiting && state.status !== "error" && notes && (
          <UpdateWhatsNew version={version} notes={notes} />
        )}
        {(state.status === "available" ||
          state.status === "checking" ||
          state.status === "ready" ||
          pending) && (
          <Button size="compact" variant="quiet" onClick={dismiss}>
            Later
          </Button>
        )}
        {(state.status === "available" || state.status === "checking") && (
          <Button
            size="compact"
            variant="accent"
            disabled={state.status === "checking"}
            onClick={() => void updates.download()}
          >
            Update
          </Button>
        )}
        {state.status === "ready" && (
          <Button
            size="compact"
            variant="accent"
            onClick={() => void updates.install().then((started) => setBlocked(!started))}
          >
            Restart now
          </Button>
        )}
        {pending && (
          <Button size="compact" variant="accent" onClick={() => void updates.retryActivation()}>
            Restart now
          </Button>
        )}
        {state.status === "error" && (
          <Button size="compact" variant="accent" onClick={() => void updates.retry()}>
            Try again
          </Button>
        )}
        {state.status === "downloading" && (
          <progress
            className="update-snackbar__progress"
            aria-label="Update download progress"
            max={100}
            value={getUpdatePercentage(state.progress) ?? undefined}
          />
        )}
      </Snackbar>
    );
  }

  if (installed.release) {
    return (
      <Snackbar
        label="Application update"
        title={`dayctl was updated to ${installed.release.version}`}
        onClose={installed.dismiss}
      >
        <UpdateWhatsNew version={installed.release.version} notes={installed.release.entries} />
      </Snackbar>
    );
  }

  return null;
}
