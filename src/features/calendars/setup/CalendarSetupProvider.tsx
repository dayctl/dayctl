import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import { Snackbar } from "../../../design-system/components";
import type { CalendarRepository } from "../calendarRepository";
import { AddCalendar } from "./AddCalendar";
import { CalendarSetupContext } from "./calendarSetupContext";
import type { CalendarSetup, SetupView } from "./calendarSetupContext";
import { describeExport } from "./exportSummary";
import type { ExportFormat, TransferRepository } from "./transfer.types";

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;

export function CalendarSetupProvider({
  calendarRepository,
  transferRepository,
  children,
}: {
  calendarRepository: CalendarRepository;
  transferRepository?: TransferRepository;
  children: ReactNode;
}) {
  const [view, setView] = useState<SetupView | null>(null);
  const origin = useRef<Element | null>(null);
  const [exported, setExported] = useState<{ title: string; detail?: string } | null>(null);

  useEffect(() => {
    const allow = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      if (!hasFiles(event) || event.defaultPrevented) return;
      event.preventDefault();
      const file = event.dataTransfer?.files[0];
      if (file && transferRepository && !document.querySelector("[role=dialog]")) {
        setView({ id: "import", file });
      }
    };

    window.addEventListener("dragover", allow);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", allow);
      window.removeEventListener("drop", drop);
    };
  }, [transferRepository]);

  const setup = useMemo<CalendarSetup>(
    () => ({
      open: (next = { id: "choice" }) => {
        origin.current = document.activeElement;
        setView(next);
      },
      canImport: transferRepository !== undefined,
      exportCalendar:
        transferRepository &&
        ((calendarId: string, format: ExportFormat) => {
          transferRepository.exportCalendar(calendarId, format).then(
            (result) => setExported(describeExport(result)),
            (reason: unknown) =>
              setExported({
                title: "Export failed",
                detail: reason instanceof Error ? reason.message : undefined,
              }),
          );
        }),
    }),
    [transferRepository],
  );

  return (
    <CalendarSetupContext value={setup}>
      {children}
      {view && (
        <AddCalendar
          view={view}
          calendarRepository={calendarRepository}
          transferRepository={transferRepository}
          onViewChange={setView}
          onClose={() => setView(null)}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target = origin.current?.isConnected
              ? origin.current
              : (document.querySelector("[data-add-calendar]") ??
                document.getElementById("main-content"));
            if (target instanceof HTMLElement) target.focus({ preventScroll: true });
          }}
        />
      )}
      {exported && (
        <Snackbar
          label="Calendar export"
          title={exported.title}
          detail={exported.detail}
          onClose={() => setExported(null)}
        />
      )}
    </CalendarSetupContext>
  );
}
