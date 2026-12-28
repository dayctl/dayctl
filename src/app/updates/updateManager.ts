import { shouldDownloadAutomatically } from "./updatePolicy";
import type { UpdateBackend, UpdateCandidate, UpdateInfo, UpdateState } from "./update.types";
import { describeFailure, describeUpdate } from "./updateDescription";
import { createUpdateInstaller } from "./updateInstaller";

type Listener = () => void;

export function createUpdateManager(backend: UpdateBackend) {
  let state: UpdateState = { status: "idle" };
  let candidate: UpdateCandidate | null = null;
  let busy = false;
  let generation = 0;
  let activeWork: Promise<unknown> = Promise.resolve();
  const listeners = new Set<Listener>();

  function publish(next: UpdateState) {
    state = next;
    for (const listener of listeners) listener();
  }

  function getSnapshot(): UpdateState {
    return state;
  }

  async function releaseCandidate() {
    const previous = candidate;
    candidate = null;
    if (previous) await previous.dispose();
  }

  async function discardCandidate() {
    try {
      await releaseCandidate();
    } catch {
      candidate = null;
    }
  }

  async function downloadCandidate(update: UpdateInfo) {
    if (!candidate) return;
    const current = candidate;
    publish({ status: "downloading", update, progress: { type: "indeterminate" } });

    try {
      await current.download((progress) => {
        if (candidate === current && state.status === "downloading") {
          publish({ status: "downloading", update, progress });
        }
      });
      if (candidate === current) publish({ status: "ready", update });
    } catch (error) {
      await discardCandidate();
      publish(describeFailure("download", error, update));
    }
  }

  async function performCheck(automaticPatchUpdates: () => boolean) {
    if (busy || state.status === "ready" || state.status === "installed") return;
    busy = true;
    const request = ++generation;
    publish({ status: "checking", update: "update" in state ? state.update : undefined });

    try {
      await discardCandidate();
      const next = await backend.check();
      if (request !== generation) {
        await next?.dispose().catch(() => undefined);
        return;
      }
      candidate = next;
      if (!next) {
        publish({ status: "upToDate" });
        return;
      }

      const update = describeUpdate(next);
      if (!update) {
        await discardCandidate();
        publish({ status: "upToDate" });
        return;
      }

      if (shouldDownloadAutomatically(update.kind, automaticPatchUpdates())) {
        await downloadCandidate(update);
      } else {
        publish({ status: "available", update });
      }
    } catch (error) {
      await discardCandidate();
      if (request === generation) publish(describeFailure("check", error));
    } finally {
      if (request === generation) busy = false;
    }
  }

  async function performDownload() {
    if (busy || state.status !== "available" || !candidate) return;
    busy = true;
    try {
      await downloadCandidate(state.update);
    } finally {
      busy = false;
    }
  }

  const installer = createUpdateInstaller({
    getState: () => state,
    getCandidate: () => candidate,
    isBusy: () => busy,
    setBusy: (next) => {
      busy = next;
    },
    publish,
    discardCandidate,
    setActiveWork: (work) => {
      activeWork = work;
    },
  });

  function check(automaticPatchUpdates: () => boolean) {
    if (busy || state.status === "ready" || state.status === "installed") {
      return Promise.resolve();
    }
    const operation = performCheck(automaticPatchUpdates);
    activeWork = operation.catch(() => undefined);
    return operation;
  }

  function download() {
    if (busy || state.status !== "available" || !candidate) return Promise.resolve();
    const operation = performDownload();
    activeWork = operation.catch(() => undefined);
    return operation;
  }

  async function retry() {
    const failed = state;
    if (failed.status !== "error" || !failed.update) return;

    await check(() => false);

    const next = getSnapshot();
    if (next.status === "error") publish(failed);
    if (next.status === "available" && next.update.version === failed.update.version) {
      await download();
    }
  }

  async function downloadAutomaticPatch(enabled: () => boolean) {
    if (!enabled() || state.status !== "available" || state.update.kind !== "patch") {
      return;
    }

    if (busy) await activeWork;

    if (!enabled() || state.status !== "available" || state.update.kind !== "patch") {
      return;
    }

    await download();
  }

  async function dispose() {
    generation += 1;
    await activeWork;
    await discardCandidate();
    busy = false;
    listeners.clear();
  }

  return {
    getSnapshot,
    subscribe(listener: Listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    check,
    download,
    retry,
    downloadAutomaticPatch,
    install: installer.install,
    retryActivation: installer.retryActivation,
    isAutomaticPatchReady: installer.isAutomaticPatchReady,
    dispose,
  };
}

export type UpdateManager = ReturnType<typeof createUpdateManager>;
