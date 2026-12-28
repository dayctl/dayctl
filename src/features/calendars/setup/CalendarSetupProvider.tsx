import { useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import type { CalendarRepository } from "../calendarRepository";
import { AddCalendar } from "./AddCalendar";
import { CalendarSetupContext } from "./calendarSetupContext";
import type { CalendarSetup, SetupView } from "./calendarSetupContext";

export function CalendarSetupProvider({
  calendarRepository,
  children,
}: {
  calendarRepository: CalendarRepository;
  children: ReactNode;
}) {
  const [view, setView] = useState<SetupView | null>(null);
  const origin = useRef<Element | null>(null);

  const setup = useMemo<CalendarSetup>(
    () => ({
      open: (next = { id: "choice" }) => {
        origin.current = document.activeElement;
        setView(next);
      },
    }),
    [],
  );

  return (
    <CalendarSetupContext value={setup}>
      {children}
      {view && (
        <AddCalendar
          view={view}
          calendarRepository={calendarRepository}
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
    </CalendarSetupContext>
  );
}
