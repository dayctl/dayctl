import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it } from "vitest";

import { PreferencesProvider } from "../../../../app/preferences/PreferencesProvider";
import { ReminderFields } from "./ReminderFields";

afterEach(cleanup);

function Fields({ initial, allDay }: { initial: readonly number[]; allDay: boolean }) {
  const [value, setValue] = useState(initial);

  return (
    <>
      <ReminderFields value={value} allDay={allDay} onChange={setValue} />
      <output>{JSON.stringify(value)}</output>
    </>
  );
}

function setup(initial: readonly number[], allDay = false) {
  render(
    <PreferencesProvider>
      <Fields initial={initial} allDay={allDay} />
    </PreferencesProvider>,
  );
}

const value = () => JSON.parse(screen.getByRole("status").textContent) as number[];
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("adds and removes reminders without repeating one", () => {
  setup([]);

  press("Add reminder");
  press("Add reminder");
  expect(value()).toEqual([10, 30]);

  fireEvent.keyDown(screen.getByRole("combobox", { name: "Reminder 2" }), { key: "Enter" });
  expect(
    screen.getByRole("option", { name: "10 minutes before" }).getAttribute("aria-disabled"),
  ).toBe("true");
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });

  press("Remove reminder: 10 minutes before");
  expect(value()).toEqual([30]);
});

it("accepts a custom lead time and ignores one out of range", async () => {
  setup([10]);
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Reminder" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: "Custom" }));

  const amount = await screen.findByRole("textbox", { name: "Reminder lead time" });
  fireEvent.change(amount, { target: { value: "45" } });
  expect(value()).toEqual([45]);
  fireEvent.change(amount, { target: { value: "99999" } });
  expect(value()).toEqual([45]);
  expect(amount.getAttribute("aria-invalid")).toBe("true");
});

it("offers days and a morning time for all-day events", () => {
  setup([-540], true);

  expect(screen.getByRole("combobox", { name: "Reminder" }).textContent).toContain("On the day");
  press("Add reminder");
  expect(value()).toEqual([-540, 900]);
});
