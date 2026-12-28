import { CornerDownLeft, Plus } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";

import { usePreferences } from "../../app/preferences/PreferencesProvider";
import { getToday } from "../../shared/calendarDate";
import { describeDraft, parseNewEvent } from "../calendar/utils/newEventArguments";
import type { Calendar } from "../calendars/calendar.types";
import type { EventRepository } from "../events/repositories/eventRepository";
import { errorMessage } from "../events/utils/errorMessage";
import { initialEditorValues } from "../events/utils/eventEditorValues";
import { formToEvent } from "../events/utils/eventFormSubmission";

interface AgendaQuickAddProps {
  repository: EventRepository;
  calendars: readonly Calendar[];
  onCreated: () => void;
}

export function AgendaQuickAdd({ repository, calendars, onCreated }: AgendaQuickAddProps) {
  const { eventDuration, dateFormat, timeFormat, defaultReminders, allDayReminders } =
    usePreferences().preferences;
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const today = getToday();
  const parsed = text.trim()
    ? parseNewEvent(text, { calendars, duration: eventDuration, today, format: dateFormat })
    : null;
  const hint = parsed?.ok
    ? describeDraft(parsed.draft, { today, format: dateFormat, timeFormat })
    : parsed?.message;

  async function create(event: FormEvent) {
    event.preventDefault();
    if (saving || !parsed) return;
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }

    setSaving(true);
    try {
      const values = initialEditorValues({ mode: "create", draft: parsed.draft }, [], calendars, {
        timed: defaultReminders,
        allDay: allDayReminders,
      })!;

      await repository.create(formToEvent(values), { minutes: values.reminders });
      setText("");
      setError("");
      onCreated();
    } catch (reason) {
      setError(errorMessage(reason, "Unable to save event."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="agenda__add" onSubmit={(event) => void create(event)}>
      <div className="agenda__field" data-invalid={Boolean(error) || undefined}>
        <Plus className="size-icon-md" aria-hidden="true" />
        <input
          type="text"
          aria-label="New event"
          aria-describedby={error || hint ? "agenda-add-hint" : undefined}
          aria-invalid={Boolean(error) || undefined}
          autoComplete="off"
          placeholder="Quick add an event…"
          value={text}
          readOnly={saving}
          onChange={(event) => {
            setText(event.target.value);
            setError("");
          }}
        />
        {parsed && (
          <button
            type="submit"
            className="agenda__submit"
            aria-label="Add event"
            title="Add event"
            disabled={saving}
          >
            <CornerDownLeft className="size-icon-sm" aria-hidden="true" />
          </button>
        )}
      </div>
      {(error || hint) && (
        <p id="agenda-add-hint" className="agenda__hint" role={error ? "alert" : undefined}>
          {error || hint}
        </p>
      )}
    </form>
  );
}
