import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { Calendar } from "./calendar.types";
import { CalendarPicker } from "./CalendarPicker";

afterEach(cleanup);

const calendar = (id: string, name: string, account: string | null): Calendar => ({
  id,
  name,
  color: "#456789",
  source: account ? "google" : "local",
  accessLevel: "owner",
  visible: true,
  isDefault: false,
  accountId: account,
  accountEmail: account,
});

const calendars = [
  calendar("personal", "Personal", null),
  calendar("work-a", "Work", "a@example.com"),
  calendar("work-b", "Work", "b@example.com"),
];

function setup(items = calendars, value = "work-b") {
  const onChange = vi.fn();
  render(<CalendarPicker label="Calendar" calendars={items} value={value} onChange={onChange} />);

  const trigger = screen.getByRole("combobox", { name: "Calendar" });

  fireEvent.keyDown(trigger, { key: "Enter" });

  return { onChange, trigger };
}

it("shows each account once and disambiguates the selected calendar", () => {
  const { trigger } = setup();

  expect(trigger.textContent).toBe("Work (b@example.com)");
  expect(screen.getAllByText("a@example.com")).toHaveLength(1);
  const group = screen.getByRole("group", { name: "b@example.com" });
  expect(within(group).getByRole("option").getAttribute("aria-selected")).toBe("true");
});

it("moves with the keyboard, selects by ID and restores focus", async () => {
  const { onChange, trigger } = setup();
  const list = screen.getByRole("listbox");

  expect(document.activeElement).toBe(list);
  fireEvent.keyDown(list, { key: "ArrowUp" });
  fireEvent.keyDown(list, { key: "Enter" });

  expect(onChange).toHaveBeenCalledWith("work-a");
  await waitFor(() => expect(document.activeElement).toBe(trigger));
});

it("closes on Escape without a change", async () => {
  const { onChange, trigger } = setup();

  fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });

  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  expect(document.activeElement).toBe(trigger);
  expect(onChange).not.toHaveBeenCalled();
});

it("offers search for larger lists", () => {
  const many = Array.from({ length: 12 }, (_, index) =>
    calendar(`c${index}`, `Calendar ${index}`, "a@example.com"),
  );
  const { onChange } = setup(many, "c0");
  const search = screen.getByRole("combobox", { name: "Search calendars" });

  expect(document.activeElement).toBe(search);
  fireEvent.change(search, { target: { value: "11" } });
  expect(screen.getAllByRole("option")).toHaveLength(1);
  fireEvent.keyDown(search, { key: "Enter" });
  expect(onChange).toHaveBeenCalledWith("c11");
});
