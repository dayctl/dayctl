import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

import type {
  CalendarAccount,
  CalendarProviderInfo,
  DisconnectProgress,
  GoogleSetupStatus,
} from "../../features/accounts/account.types";
import type { AccountRepository } from "../../features/accounts/accountRepository";
import { toNativeIpcError } from "./nativeIpcError";

function invokeAccount<T>(
  command: string,
  args: Record<string, unknown> | undefined,
  fallback: string,
) {
  return invoke<T>(command, args).catch((reason: unknown) => {
    throw toNativeIpcError(reason, fallback);
  });
}

export const tauriAccountRepository: AccountRepository = {
  list: () =>
    isTauri()
      ? invokeAccount<CalendarAccount[]>("list_accounts", undefined, "Unable to load accounts.")
      : Promise.resolve([]),

  setupStatus: () =>
    isTauri()
      ? invokeAccount<GoogleSetupStatus>(
          "google_setup_status",
          undefined,
          "Unable to check Google Calendar availability.",
        )
      : Promise.resolve({
          configured: false,
          message: "Google Calendar is unavailable in this build.",
        }),

  providerInfo: () =>
    isTauri()
      ? invokeAccount<CalendarProviderInfo[]>(
          "list_calendar_providers",
          undefined,
          "Unable to check calendar provider availability.",
        )
      : Promise.resolve([
          {
            provider: "google",
            availability: {
              available: false,
              reason: "Native calendar providers are unavailable in the browser.",
            },
            capabilities: {
              calendarDiscovery: false,
              incrementalSync: false,
              conditionalUpdates: false,
              conditionalDeletes: false,
              idempotentCreation: false,
            },
          },
          {
            provider: "caldav",
            availability: {
              available: false,
              reason: "Native calendar providers are unavailable in the browser.",
            },
            capabilities: {
              calendarDiscovery: false,
              incrementalSync: false,
              conditionalUpdates: false,
              conditionalDeletes: false,
              idempotentCreation: false,
            },
          },
        ]),

  connectGoogle: () =>
    invokeAccount("connect_google", undefined, "Unable to connect Google account."),

  reconnect: (id) =>
    invokeAccount(
      "reconnect_google",
      { accountId: id, manageCalendars: false },
      "Unable to reconnect this account.",
    ),

  connectCalDav: ({ url, username, password }) =>
    invokeAccount(
      "connect_caldav",
      { url, username, password },
      "Unable to connect CalDAV account.",
    ),

  cancelGoogle: () =>
    isTauri()
      ? invokeAccount("cancel_google_authorization", undefined, "Unable to cancel authorization.")
      : Promise.resolve(),

  disconnect: (id, operationId) =>
    invokeAccount("disconnect_account", { id, operationId }, "Unable to disconnect this account."),

  cancelDisconnect: (operationId) =>
    invokeAccount("cancel_disconnect_account", { operationId }, "Unable to cancel disconnection."),

  subscribeDisconnect: (onProgress) =>
    isTauri()
      ? listen<DisconnectProgress>("dayctl://account-disconnect-progress", (event) =>
          onProgress(event.payload),
        )
      : Promise.resolve(() => undefined),

  synchronize: (id) =>
    invokeAccount(
      "synchronize_account",
      { accountId: id },
      "Unable to synchronize this calendar account.",
    ),

  subscribe: (onChange) =>
    isTauri()
      ? listen("dayctl://sync-status-changed", () => onChange()).catch((reason: unknown) => {
          throw toNativeIpcError(reason, "Unable to subscribe to account status updates.");
        })
      : Promise.resolve(() => undefined),
};
