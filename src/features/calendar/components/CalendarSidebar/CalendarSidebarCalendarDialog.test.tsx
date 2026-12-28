import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Calendar } from "../../../calendars/calendar.types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CalendarSidebarCalendarDialog } from "./CalendarSidebarCalendarDialog";

afterEach(cleanup);

describe("CalendarSidebarCalendarDialog", () => {
  const remote: Calendar = {
    id: "remote",
    name: "Team",
    color: "#336699",
    source: "google",
    accessLevel: "owner",
    visible: true,
    isDefault: false,
    accountId: "account",
    accountEmail: "person@example.com",
    renameScope: "shared",
  };

  const local: Calendar = {
    ...remote,
    id: "local",
    source: "local",
    accountId: null,
    accountEmail: null,
    renameScope: undefined,
  };

  it("keeps invalid names in the editor and does not write", () => {
    const onSave = vi.fn();
    render(
      <CalendarSidebarCalendarDialog
        calendar={local}
        deleting={false}
        open
        eventCount={0}
        onOpenChange={vi.fn()}
        onSave={onSave}
        onDelete={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText("Calendar name"), { target: { value: " " } });
    fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
    expect(screen.getByRole("alert").textContent).toContain("1 and 80");
    expect(onSave).not.toHaveBeenCalled();
  });

  it("explains that deletion removes local events", () => {
    render(
      <CalendarSidebarCalendarDialog
        calendar={local}
        deleting
        open
        eventCount={2}
        onOpenChange={vi.fn()}
        onSave={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.getByText(/its 2 events from this Mac/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
  });

  function renderEditor(calendar: Calendar, onSave = vi.fn().mockResolvedValue(true)) {
    render(
      <CalendarSidebarCalendarDialog
        calendar={calendar}
        deleting={false}
        open
        eventCount={0}
        onOpenChange={vi.fn()}
        onSave={onSave}
        onDelete={vi.fn()}
      />,
    );
    return onSave;
  }

  it("renames writable account calendars and saves with the shared shortcut", async () => {
    const onSave = renderEditor(remote);
    const input = screen.getByLabelText<HTMLInputElement>("Calendar name");
    expect(input.disabled).toBe(false);
    fireEvent.change(input, { target: { value: "  Crew  " } });
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith("Crew", "#336699");
  });

  it("keeps read-only account calendars rename-locked and says personal names stay personal", () => {
    renderEditor({ ...remote, accessLevel: "reader", renameScope: null });
    expect(screen.getByLabelText<HTMLInputElement>("Calendar name").disabled).toBe(true);
  });

  it("explains that a personal display name is only visible to the user", () => {
    renderEditor({ ...remote, accessLevel: "reader", renameScope: "personal" });
    expect(screen.getByText(/only yours/)).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("Calendar name").disabled).toBe(false);
  });

  it("does not submit an invalid name through the shortcut", () => {
    const onSave = renderEditor(remote);
    const input = screen.getByLabelText("Calendar name");
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter", metaKey: true });
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("1 and 80");
  });
});
