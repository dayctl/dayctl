import type { UpdateInfo, UpdateState } from "./update.types";

const STAGES = { available: 0, downloading: 1, ready: 2, error: 3, installing: 4, installed: 4 };

export interface UpdateDismissal {
  version: string;
  stage: number;
}

export function getUpdateNotice(
  state: UpdateState,
  automaticPatchUpdates: boolean,
): { update: UpdateInfo; stage: number } | null {
  if (!("update" in state) || !state.update) return null;
  if (state.status === "error" && state.operation === "check") return null;

  const { update } = state;
  const status = state.status === "checking" ? "available" : state.status;
  const background =
    status === "available" ||
    status === "downloading" ||
    (state.status === "error" && state.operation === "download");

  if (background && update.kind === "patch" && automaticPatchUpdates) return null;

  return { update, stage: STAGES[status] };
}

export function isNoticeDismissed(
  notice: { update: UpdateInfo; stage: number },
  dismissal: UpdateDismissal | null,
): boolean {
  return dismissal?.version === notice.update.version && notice.stage <= dismissal.stage;
}
