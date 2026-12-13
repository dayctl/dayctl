import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";

import { Select } from "../../../../design-system/components";
import type { Calendar } from "../../../calendars/calendar.types";
import { tauriCalendarRepository } from "../../../../platform/tauri/tauriCalendarRepository";
import { SettingsField } from "../SettingsField";
import { SETTINGS_SEARCH_BY_ID, SETTINGS_SEARCH_IDS } from "../../search/settingsSearchCatalog";

export function SettingsCalendarDefault() {
  const [calendars, setCalendars] = useState<Calendar[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const selected =
    calendars.find(
      (calendar) =>
        calendar.isDefault &&
        (calendar.accessLevel === "owner" || calendar.accessLevel === "writer"),
    )?.id ?? "";

  useEffect(() => {
    let active = true;
    const refresh = () =>
      tauriCalendarRepository
        .list()
        .then((items) => {
          if (active) {
            setCalendars(items);
            setError("");
            setLoading(false);
          }
        })
        .catch((reason: unknown) => {
          if (active) {
            setError(reason instanceof Error ? reason.message : "Unable to load calendars.");
            setLoading(false);
          }
        });
    void refresh();
    let unlisten: (() => void) | undefined;
    void Promise.resolve()
      .then(() => listen("yellowey://calendar-data-changed", () => void refresh()))
      .then((cleanup) => {
        if (active) unlisten = cleanup;
        else cleanup();
      })
      .catch(() => undefined);
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  return (
    <SettingsField
      id={SETTINGS_SEARCH_IDS.defaultCalendar}
      label={SETTINGS_SEARCH_BY_ID[SETTINGS_SEARCH_IDS.defaultCalendar].label}
    >
      <Select
        label="Default calendar"
        size="compact"
        value={selected}
        options={calendars
          .filter(
            (calendar) => calendar.accessLevel === "owner" || calendar.accessLevel === "writer",
          )
          .map((calendar) => ({
            value: calendar.id,
            label:
              calendar.source === "google" && calendar.accountEmail
                ? `${calendar.accountEmail} · ${calendar.name}`
                : calendar.name,
          }))}
        onChange={(id) => {
          void tauriCalendarRepository.updatePresentation({ id, isDefault: true }).then(
            (saved) => {
              setCalendars((items) =>
                items.map((item) => ({ ...item, isDefault: item.id === saved.id })),
              );
              setError("");
            },
            () => setError("Unable to update the default calendar."),
          );
        }}
        disabled={loading || Boolean(error) || calendars.length === 0}
      />
      {loading && (
        <p className="m-0 text-xs text-secondary" role="status">
          Loading calendars…
        </p>
      )}
      {!loading && !error && calendars.length === 0 && (
        <p className="m-0 text-xs text-secondary" role="status">
          No calendars available.
        </p>
      )}
      {error && (
        <p className="m-0 text-xs text-danger" role="alert">
          {error}
        </p>
      )}
      {!loading && !error && calendars.length > 0 && selected === "" && (
        <p className="m-0 text-xs text-danger" role="alert">
          No writable default calendar is available.
        </p>
      )}
    </SettingsField>
  );
}
