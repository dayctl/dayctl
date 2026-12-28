import { fireEvent, screen } from "@testing-library/react";
import { useState } from "react";

import { TimePicker } from "./TimePicker";

import type { TimePickerFormat } from "./timeValue";

export function Controlled({
  initialValue = "09:07",
  format = "24h",
  disabled = false,
  preserveDraftOnEscape = false,
}: {
  initialValue?: string;
  format?: TimePickerFormat;
  disabled?: boolean;
  preserveDraftOnEscape?: boolean;
}) {
  const [value, setValue] = useState(initialValue);

  return (
    <>
      <TimePicker
        label="Starts time"
        value={value}
        format={format}
        disabled={disabled}
        preserveDraftOnEscape={preserveDraftOnEscape}
        onChange={setValue}
      />
      <output>{value}</output>
    </>
  );
}

export const committed = () => document.querySelector("output")!.textContent;

export const field = () =>
  screen.getByRole<HTMLInputElement>("combobox", {
    name: "Starts time",
  });

export const option = (name: string) => screen.getByRole("option", { name });

export async function openPicker() {
  field().focus();

  fireEvent.keyDown(field(), { key: "ArrowDown" });

  return screen.findByRole("listbox");
}

export function activeOption() {
  const id = field().getAttribute("aria-activedescendant");

  return id ? document.getElementById(id) : null;
}
