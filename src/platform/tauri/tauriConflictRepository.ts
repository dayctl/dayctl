import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { ConflictRepository } from "../../features/accounts/conflictRepository";
import type { SyncConflict } from "../../features/accounts/account.types";
import { toNativeIpcError } from "./nativeIpcError";

async function invokeConflict<T>(command: string, args: Record<string, unknown>, fallback: string) {
  try {
    return await invoke<T>(command, args);
  } catch (reason) {
    throw toNativeIpcError(reason, fallback);
  }
}

export const tauriConflictRepository: ConflictRepository = {
  list: (accountId) =>
    isTauri()
      ? invokeConflict<SyncConflict[]>(
          "list_sync_conflicts",
          { accountId: accountId ?? null },
          "Unable to load synchronization conflicts.",
        )
      : Promise.resolve([]),
  get: (conflictId) =>
    invokeConflict<SyncConflict>(
      "get_sync_conflict",
      { conflictId },
      "Unable to load this conflict.",
    ),
  resolve: (conflictId, revision, resolution) =>
    invokeConflict(
      "resolve_sync_conflict",
      { conflictId, revision, resolution },
      "Unable to resolve this conflict.",
    ),
  subscribe: (onChange) =>
    isTauri()
      ? listen("dayctl://sync-status-changed", () => onChange()).catch((reason: unknown) => {
          throw toNativeIpcError(reason, "Unable to subscribe to conflict updates.");
        })
      : Promise.resolve(() => undefined),
};
