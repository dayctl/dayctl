import { fireEvent, screen } from "@testing-library/react";
import { useState } from "react";

import type { DateFormat } from "../../../shared/dateFormat";
import { DatePicker } from "./DatePicker";

export function ControlledPicker({
  initialValue = "2026-12-04",
  minDate,
  maxDate,
  dateFormat,
  preserveDraftOnEscape = false,
}: {
  initialValue?: string;
  minDate?: string;
  maxDate?: string;
  dateFormat?: DateFormat;
  preserveDraftOnEscape?: boolean;
}) {
  const [value, setValue] = useState(initialValue);

  return (
    <>
      <DatePicker
        value={value}
        onChange={setValue}
        label="Starts date"
        minDate={minDate}
        maxDate={maxDate}
        dateFormat={dateFormat}
        preserveDraftOnEscape={preserveDraftOnEscape}
      />
      <output>{value}</output>
    </>
  );
}

export function field() {
  return screen.getByRole<HTMLInputElement>("textbox", {
    name: "Starts date",
  });
}

export function committed() {
  return document.querySelector("output")?.textContent;
}

export async function openPicker() {
  const trigger = field();

  trigger.focus();
  fireEvent.keyDown(trigger, { key: "ArrowDown" });

  const dialog = await screen.findByRole("dialog", {
    name: "Starts date date picker",
  });

  return { trigger, dialog };
}
