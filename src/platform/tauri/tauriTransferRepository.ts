import { invoke, isTauri } from "@tauri-apps/api/core";

import type {
  ExportResult,
  ImportPreview,
  OpenedImport,
  TransferRepository,
} from "../../features/calendars/setup/transfer.types";
import { getViewerTimeZone } from "../../shared/viewerTimeZone";
import { toNativeIpcError } from "./nativeIpcError";

const MAX_FILE_BYTES = 16 * 1024 * 1024;

function call<T>(task: Promise<T>, fallback: string): Promise<T> {
  return task.catch((reason: unknown) => {
    throw toNativeIpcError(reason, fallback);
  });
}

const repository: TransferRepository = {
  open: async (file) => {
    if (file.size > MAX_FILE_BYTES) {
      throw new Error(
        "This file is too large. dayctl imports up to 16 MB and 20,000 events at once.",
      );
    }
    const bytes = new Uint8Array(await file.arrayBuffer());

    return call(
      invoke<OpenedImport>("open_import", bytes, {
        headers: { "x-time-zone": getViewerTimeZone() },
      }),
      "Unable to read this file.",
    );
  },
  preview: (request) =>
    call(
      invoke<ImportPreview>("preview_import", { ...request, timeZone: getViewerTimeZone() }),
      "Unable to read these events.",
    ),
  confirm: (request) =>
    call(
      invoke<{ imported: number; skipped: number }>("confirm_import", {
        request: { ...request, timeZone: getViewerTimeZone() },
      }),
      "Unable to import these events.",
    ),
  close: () => call(invoke<void>("close_import"), "Unable to close this file."),
  exportCalendar: (calendarId, format) =>
    call(
      invoke<ExportResult>("export_calendar", {
        calendarId,
        format,
        timeZone: getViewerTimeZone(),
      }),
      "Unable to export this calendar.",
    ),
};

export const tauriTransferRepository = isTauri() ? repository : undefined;
