import { useState } from "react";
import { FileInput } from "lucide-react";

import { Button } from "../../../design-system/components";
import { CalendarPicker } from "../CalendarPicker";
import { PROVIDER_TEXT } from "../calendarProviders";
import type { CalendarRepository } from "../calendarRepository";
import type { AddCalendarStepProps } from "./addCalendarStep.types";
import { AddCalendarFooter } from "./AddCalendarFooter";
import { AddCalendarImportMapping } from "./AddCalendarImportMapping";
import { AddCalendarImportPreview } from "./AddCalendarImportPreview";
import type { TransferRepository } from "./transfer.types";
import { useCalendarImport } from "./useCalendarImport";

interface AddCalendarImportProps extends AddCalendarStepProps {
  repository: TransferRepository;
  calendarRepository: CalendarRepository;
  file?: File;
}

const events = (count: number) => `${count} event${count === 1 ? "" : "s"}`;

export function AddCalendarImport({
  repository,
  calendarRepository,
  file,
  onBusyChange,
  onBack,
  onClose,
}: AddCalendarImportProps) {
  const state = useCalendarImport(repository, calendarRepository, file, onBusyChange);
  const [over, setOver] = useState(false);
  const { opened, preview, busy } = state;
  const target = state.calendars.find(({ id }) => id === state.calendarId);

  if (state.imported !== null) {
    return (
      <div className="grid gap-4">
        <p className="m-0 text-sm" role="status">
          Added {events(state.imported)} to {target?.name}.
        </p>
        <div className="flex justify-end">
          <Button variant="accent" primary onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    );
  }

  if (!opened) {
    return (
      <div className="grid gap-3">
        <label
          data-over={over || undefined}
          className="grid min-h-28 cursor-pointer place-content-center justify-items-center gap-2 rounded-control border border-dashed border-border p-4 text-center text-sm text-secondary focus-within:bg-focus-background focus-within:text-primary hover:bg-surface-hover hover:text-primary data-[over]:bg-surface-hover data-[over]:text-primary"
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setOver(false);
            const dropped = event.dataTransfer.files[0];
            if (dropped && !busy) void state.open(dropped);
          }}
        >
          <FileInput className="size-icon-lg" aria-hidden="true" />
          <span>{busy ? "Reading the file…" : "Choose a file, or drop it here"}</span>
          <span className="text-xs">ICS, CSV or Excel (.xlsx), up to 16 MB</span>
          <input
            type="file"
            className="sr-only"
            aria-label="Calendar file"
            accept=".ics,.ical,.csv,.xlsx"
            disabled={busy}
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              event.target.value = "";
              if (chosen) void state.open(chosen);
            }}
          />
        </label>
        <AddCalendarFooter busy={busy} error={state.error} onBack={onBack} onClose={onClose} />
      </div>
    );
  }

  const chosen = preview ? preview.newCount + (state.includeSimilar ? preview.similarCount : 0) : 0;
  const blocked = busy || chosen === 0 || (preview?.synced === true && !state.confirmedUpload);

  return (
    <div className="grid gap-4">
      <div className="grid gap-1 text-sm text-secondary">
        Add to
        <CalendarPicker
          label="Add to calendar"
          calendars={state.calendars}
          value={state.calendarId}
          disabled={busy}
          onChange={state.chooseCalendar}
        />
      </div>
      {opened.table && state.mapping && (
        <AddCalendarImportMapping
          table={opened.table}
          mapping={state.mapping}
          disabled={busy}
          onChange={state.changeMapping}
        />
      )}
      {preview ? (
        <AddCalendarImportPreview
          preview={preview}
          service={
            target && target.source !== "local" ? PROVIDER_TEXT[target.source].service : null
          }
          includeSimilar={state.includeSimilar}
          confirmedUpload={state.confirmedUpload}
          onIncludeSimilarChange={state.setIncludeSimilar}
          onConfirmedUploadChange={state.setConfirmedUpload}
        />
      ) : (
        !state.error && (
          <p className="m-0 text-sm text-secondary" role="status">
            {state.mapping?.start === null
              ? "Choose the column with the start date."
              : "Reading events…"}
          </p>
        )
      )}
      <AddCalendarFooter busy={busy} error={state.error} onBack={onBack} onClose={onClose}>
        <Button variant="accent" primary disabled={blocked} onClick={() => void state.confirm()}>
          {busy ? "Importing…" : chosen ? `Import ${events(chosen)}` : "Import"}
        </Button>
      </AddCalendarFooter>
    </div>
  );
}
