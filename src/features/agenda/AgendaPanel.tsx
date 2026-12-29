import { Bell, Ellipsis } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { usePreferences } from "../../app/preferences/PreferencesProvider";
import { Button, DropdownMenu, IconButton } from "../../design-system/components";
import { tauriAgendaWindow } from "../../platform/tauri/agendaWindow";
import { tauriReminders } from "../../platform/tauri/reminders";
import { tauriSettingsWindow } from "../../platform/tauri/settingsWindow";
import { getDateKey } from "../../shared/calendarDate";
import { useCurrentTime } from "../../shared/useCurrentTime";
import type { CalendarRepository } from "../calendars/calendarRepository";
import { useCalendars } from "../calendars/useCalendars";
import type { CalendarEvent } from "../events/event.types";
import type { EventRepository } from "../events/repositories/eventRepository";
import { AgendaDate } from "./AgendaDate";
import { AgendaEvent } from "./AgendaEvent";
import { getAgendaSections } from "./agendaSections";
import { describeSection } from "./agendaText";
import { AgendaQuickAdd } from "./AgendaQuickAdd";
import { useAgendaEvents } from "./useAgendaEvents";

import "./AgendaPanel.css";
import "./AgendaEvents.css";

interface AgendaPanelProps {
  repository: EventRepository;
  calendarRepository: CalendarRepository;
}

function leave(action: Promise<unknown>) {
  void tauriAgendaWindow.close().catch(() => undefined);
  void action.catch(() => undefined);
}

function moveFocus(event: KeyboardEvent<HTMLElement>) {
  const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;

  if (!step || event.nativeEvent.isComposing) return;

  const controls = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(
      ".agenda__header ~ * :is(button:enabled, input)",
    ),
  ];
  const index = controls.indexOf(document.activeElement as HTMLElement);
  const next = index < 0 ? (step > 0 ? 0 : controls.length - 1) : index + step;

  event.preventDefault();
  controls[Math.min(controls.length - 1, Math.max(0, next))]?.focus();
}

export function AgendaPanel({ repository, calendarRepository }: AgendaPanelProps) {
  const { dateFormat, timeFormat, interfaceScale } = usePreferences().preferences;
  const now = useCurrentTime();
  const panelRef = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(0);
  const { calendars, visibleCalendarIds } = useCalendars(calendarRepository);
  const { events, failed, refresh } = useAgendaEvents(repository, getDateKey(now));
  const visible = (events ?? []).filter(({ calendarId = "local-personal" }) =>
    visibleCalendarIds.has(calendarId),
  );
  const sections = getAgendaSections(visible, now);
  const options = { now, dateFormat, timeFormat };

  useLayoutEffect(() => {
    const panel = panelRef.current;

    if (!panel || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      void tauriAgendaWindow
        .resize(panel.offsetHeight, interfaceScale / 100)
        .catch(() => undefined);
    });

    observer.observe(panel);

    return () => observer.disconnect();
  }, [interfaceScale]);

  useEffect(
    () =>
      tauriAgendaWindow.subscribeToShown(() => {
        setShown((count) => count + 1);
        panelRef.current?.focus({ preventScroll: true });
      }),
    [],
  );

  function openEvent({ id, startsAt, allDay = false }: CalendarEvent) {
    leave(tauriReminders.open({ eventId: id, startsAt, allDay }));
  }

  return (
    <main
      ref={panelRef}
      className="agenda text-primary"
      aria-label="Upcoming events"
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.defaultPrevented || !event.currentTarget.contains(event.target as Node)) return;
        if (event.key === "Escape") void tauriAgendaWindow.close().catch(() => undefined);
        else moveFocus(event);
      }}
    >
      <AgendaDate
        date={now}
        dateFormat={dateFormat}
        onOpenSettings={() => leave(tauriSettingsWindow.open())}
      />

      <div className="agenda__events">
        {failed ? (
          <p className="agenda__empty" role="alert">
            Your events could not be loaded.{" "}
            <Button size="compact" variant="quiet" onClick={() => void refresh()}>
              Try again
            </Button>
          </p>
        ) : (
          events &&
          sections.length === 0 && <p className="agenda__empty">You’re free for the next 7 days.</p>
        )}

        {sections.map((section) => (
          <section key={section.key} aria-labelledby={`agenda-${section.key}`}>
            <h2 id={`agenda-${section.key}`} className="agenda__day" data-kind={section.kind}>
              {describeSection(section, options)}
            </h2>
            <ul className="agenda__list">
              {section.events.map((event) => (
                <li key={event.id}>
                  <AgendaEvent
                    event={event}
                    section={section}
                    color={calendars.find(({ id }) => id === event.calendarId)?.color}
                    options={options}
                    onOpen={openEvent}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <AgendaQuickAdd
        repository={repository}
        calendars={calendars}
        onCreated={() => void refresh()}
      />

      <footer className="agenda__footer">
        <Button className="agenda__open" onClick={() => leave(tauriAgendaWindow.showMainWindow())}>
          Open calendar
        </Button>
        <IconButton
          icon={Bell}
          size="compact"
          aria-label="Notification settings"
          title="Notification settings"
          onClick={() => leave(tauriSettingsWindow.open("notifications"))}
        />
        <DropdownMenu
          key={shown}
          icon={Ellipsis}
          triggerAriaLabel="More actions"
          items={[
            { label: "Settings", onSelect: () => leave(tauriSettingsWindow.open()) },
            {
              label: "Quit dayctl",
              separatorBefore: true,
              onSelect: () => leave(tauriAgendaWindow.quit()),
            },
          ]}
        />
      </footer>
    </main>
  );
}
