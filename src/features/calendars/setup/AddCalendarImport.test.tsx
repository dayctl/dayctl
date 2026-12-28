import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { PreferencesProvider } from "../../../app/preferences/PreferencesProvider";
import { createMemoryCalendarRepository } from "../memoryCalendarRepository";
import { AddCalendarImport } from "./AddCalendarImport";
import type { ImportMapping, ImportPreview, OpenedImport } from "./transfer.types";

afterEach(cleanup);

const mapping: ImportMapping = {
  title: 0,
  start: 1,
  startTime: null,
  end: null,
  endTime: null,
  allDay: null,
  location: null,
  description: null,
  repeats: null,
  timeZone: null,
  uid: null,
  dateOrder: "dayFirst",
};

const preview: ImportPreview = {
  newCount: 2,
  existingCount: 1,
  similarCount: 1,
  guestCount: 1,
  skippedCount: 0,
  skipped: [],
  events: [
    {
      title: "Planning",
      allDay: true,
      startsAt: "2027-01-04",
      endsAt: "2027-01-05",
      repeats: false,
      state: "new",
    },
  ],
  synced: false,
};

function setup(changes: Partial<ImportPreview> = {}, table: OpenedImport["table"] = null) {
  const repository = {
    open: vi.fn().mockResolvedValue({ token: "one", name: null, table }),
    preview: vi.fn().mockResolvedValue({ ...preview, ...changes }),
    confirm: vi.fn().mockResolvedValue({ imported: 3, skipped: 0 }),
    close: vi.fn().mockResolvedValue(undefined),
    exportCalendar: vi.fn(),
  };
  const file = new File(["BEGIN:VCALENDAR"], "team.ics");
  const view = render(
    <PreferencesProvider>
      <AddCalendarImport
        repository={repository}
        calendarRepository={createMemoryCalendarRepository()}
        onBusyChange={vi.fn()}
        onClose={vi.fn()}
      />
    </PreferencesProvider>,
  );

  fireEvent.change(screen.getByLabelText("Calendar file"), { target: { files: [file] } });
  return { repository, view };
}

it("shows what a file adds before anything is written", async () => {
  const { repository, view } = setup();

  expect(await screen.findByText("2 new, 1 already in this calendar.")).toBeTruthy();
  expect(screen.getByText(/nobody is notified/)).toBeTruthy();
  expect(repository.confirm).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("checkbox", { name: /Also add 1 event/ }));
  fireEvent.click(screen.getByRole("button", { name: /^Import 3 events/ }));
  expect(await screen.findByText("Added 3 events to Personal.")).toBeTruthy();
  expect(repository.confirm).toHaveBeenCalledWith({
    token: "one",
    calendarId: "local-personal",
    mapping: null,
    includeSimilar: true,
    confirmedUpload: false,
  });

  view.unmount();
  expect(repository.close).toHaveBeenCalled();
});

it("needs a separate confirmation before it uploads to a synced calendar", async () => {
  const { repository } = setup({ synced: true });
  const submit = await screen.findByRole<HTMLButtonElement>("button", { name: /^Import 2/ });

  expect(submit.disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox", { name: /^Upload these events/ }));
  fireEvent.click(submit);
  await waitFor(() =>
    expect(repository.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ confirmedUpload: true }),
    ),
  );
});

it("previews a table with its columns and waits for a start date", async () => {
  const { repository } = setup(
    {},
    { headers: ["What", "When"], rows: [["Planning", "4.1.2027"]], mapping },
  );

  await screen.findByText(/2 new/);
  expect(repository.preview).toHaveBeenCalledWith({
    token: "one",
    calendarId: "local-personal",
    mapping,
  });
  expect(screen.getByText("Columns")).toBeTruthy();
});

it("does not offer an import without a start column", async () => {
  const { repository } = setup(
    {},
    { headers: ["What"], rows: [["Planning"]], mapping: { ...mapping, start: null } },
  );

  expect(await screen.findByText("Choose the column with the start date.")).toBeTruthy();
  expect(repository.preview).not.toHaveBeenCalled();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: /^Import/ }).disabled).toBe(true);
});
