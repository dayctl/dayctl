import { classifyUpdateFailure, getUpdateFailureAdvice } from "./updateFailure";
import type { UpdateCandidate, UpdateInfo, UpdateInstallMode, UpdateState } from "./update.types";

type ReleaseLock = () => void;

interface UpdateInstallerOptions {
  getState: () => UpdateState;
  getCandidate: () => UpdateCandidate | null;
  isBusy: () => boolean;
  setBusy: (busy: boolean) => void;
  publish: (state: UpdateState) => void;
  discardCandidate: () => Promise<void>;
  setActiveWork: (work: Promise<unknown>) => void;
}

export function createUpdateInstaller(options: UpdateInstallerOptions) {
  let pendingActivation: {
    candidate: UpdateCandidate;
    update: UpdateInfo;
    mode: UpdateInstallMode;
  } | null = null;

  function isAutomaticPatchReady() {
    const state = options.getState();
    return state.status === "ready" && state.update.kind === "patch";
  }

  async function activateInstalledUpdate(): Promise<boolean> {
    const pending = pendingActivation;
    if (!pending) return false;

    try {
      await pending.candidate.activate(pending.mode);
      pendingActivation = null;
      options.publish({ status: "installed", update: pending.update });
      await options.discardCandidate();
      return true;
    } catch {
      options.publish({
        status: "installed",
        update: pending.update,
        activationPending: true,
      });
      return false;
    }
  }

  async function performInstall(
    acquireLock: () => ReleaseLock | null,
    automatic: boolean,
    automaticPatchUpdates: () => boolean,
  ) {
    const candidate = options.getCandidate();
    const state = options.getState();
    if (options.isBusy() || !candidate || state.status !== "ready") return false;
    if (automatic && (!isAutomaticPatchReady() || !automaticPatchUpdates())) return false;

    const release = acquireLock();
    if (!release) return false;

    options.setBusy(true);
    const update = state.update;
    options.publish({ status: "installing", update });

    try {
      try {
        await candidate.install();
      } catch (error) {
        const reason = classifyUpdateFailure("install", error);

        await options.discardCandidate();
        options.publish({
          status: "error",
          operation: "install",
          reason,
          message: `Unable to install the update. ${getUpdateFailureAdvice(reason)}`,
          update,
        });
        release();
        return false;
      }

      pendingActivation = {
        candidate,
        update,
        mode: automatic ? "quit" : "restart",
      };
      return await activateInstalledUpdate();
    } finally {
      options.setBusy(false);
    }
  }

  function retryActivation(): Promise<boolean> {
    if (options.isBusy() || !pendingActivation) return Promise.resolve(false);

    options.setBusy(true);
    options.publish({ status: "installing", update: pendingActivation.update });
    const operation = activateInstalledUpdate().finally(() => options.setBusy(false));
    options.setActiveWork(operation.catch(() => undefined));
    return operation;
  }

  function install(
    acquireLock: () => ReleaseLock | null,
    automatic = false,
    automaticPatchUpdates: () => boolean = () => true,
  ) {
    if (options.isBusy() || options.getState().status !== "ready") return Promise.resolve(false);
    const operation = performInstall(acquireLock, automatic, automaticPatchUpdates);
    options.setActiveWork(operation.catch(() => undefined));
    return operation;
  }

  return { install, retryActivation, isAutomaticPatchReady };
}
