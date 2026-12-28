import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { afterEach, describe, expect, it } from "vitest";
import { TimePicker } from "./TimePicker";
import { parseTime } from "./timeValue";

import {
  Controlled,
  committed,
  field,
  option,
  openPicker,
  activeOption,
} from "./TimePicker.testSupport";

afterEach(cleanup);

describe("TimePicker", () => {
  it("parses short entry and rejects impossible times", () => {
    expect(parseTime("9")).toBe("09:00");
    expect(parseTime("937")).toBe("09:37");
    expect(parseTime("23:59")).toBe("23:59");
    expect(parseTime("24:00")).toBeNull();
    expect(parseTime("12:60")).toBeNull();
    expect(parseTime("ab")).toBeNull();
  });

  it("keeps the committed value while input is invalid and reverts on Escape", () => {
    render(<Controlled />);

    fireEvent.change(field(), { target: { value: "99" } });
    fireEvent.blur(field());

    expect(committed()).toBe("09:07");
    expect(field().getAttribute("aria-invalid")).toBe("true");
    expect(field().checkValidity()).toBe(false);

    fireEvent.keyDown(field(), { key: "Escape" });

    expect(field().value).toBe("09:07");
    expect(field().checkValidity()).toBe(true);
  });

  it("retains incomplete manual input until it is completed or reset", () => {
    render(<Controlled />);

    fireEvent.change(field(), { target: { value: "9:" } });
    expect(field().value).toBe("9:");
    expect(committed()).toBe("09:07");
    expect(field().getAttribute("aria-invalid")).toBe("true");

    fireEvent.keyDown(field(), { key: "Escape" });
    expect(field().value).toBe("09:07");
    expect(committed()).toBe("09:07");
  });

  it("can preserve invalid input when Escape belongs to the containing editor", () => {
    render(<Controlled preserveDraftOnEscape />);
    fireEvent.change(field(), { target: { value: "99" } });

    const escaped = fireEvent.keyDown(field(), { key: "Escape" });

    expect(escaped).toBe(true);
    expect(field().value).toBe("99");
    expect(field().getAttribute("aria-invalid")).toBe("true");
    expect(field().checkValidity()).toBe(false);
    expect(committed()).toBe("09:07");
  });

  it("has one closed tab stop and does not open while disabled", () => {
    render(<TimePicker label="Starts time" value="09:07" onChange={() => undefined} disabled />);
    expect(screen.getAllByRole("combobox", { name: "Starts time" })).toHaveLength(1);
    expect(field().hasAttribute("disabled")).toBe(true);

    fireEvent.click(field());
    fireEvent.keyDown(field(), { key: "ArrowDown" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("leaves focus on an outside control when dismissed", async () => {
    render(
      <>
        <Controlled />
        <button type="button">Outside</button>
      </>,
    );
    fireEvent.click(field());
    await screen.findByRole("listbox", { name: "Starts time picker" });
    const outside = screen.getByRole("button", { name: "Outside" });
    outside.focus();
    fireEvent.pointerDown(outside);

    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(document.activeElement).toBe(outside);
  });

  it("commits exact minutes on blur", () => {
    render(<Controlled />);

    fireEvent.change(field(), { target: { value: "1:23" } });
    fireEvent.blur(field());

    expect(committed()).toBe("01:23");
  });

  it("uses a single focusable input without a separate trigger", () => {
    render(<Controlled />);

    expect(screen.getAllByRole("combobox")).toHaveLength(1);
    expect(screen.queryByRole("button")).toBeNull();
    expect(field().tabIndex).toBe(0);
  });

  it("opens the picker on click", async () => {
    render(<Controlled />);

    field().focus();
    fireEvent.click(field());

    expect(await screen.findByRole("listbox")).toBeTruthy();
    expect(field().getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(field());
  });

  it("opens the picker with ArrowDown", async () => {
    render(<Controlled />);

    await openPicker();

    expect(field().getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(field());
    expect(activeOption()).toBe(option("09:07"));
  });

  it("opens the picker with ArrowUp", async () => {
    render(<Controlled />);

    field().focus();
    fireEvent.keyDown(field(), { key: "ArrowUp" });

    expect(await screen.findByRole("listbox")).toBeTruthy();
    expect(activeOption()).toBe(option("09:07"));
  });

  it("preserves the current time outside quarter-hour intervals", async () => {
    render(<Controlled />);

    await openPicker();

    expect(option("09:07").getAttribute("aria-selected")).toBe("true");
    expect(activeOption()).toBe(option("09:07"));
    expect(committed()).toBe("09:07");
  });

  it("does not open when disabled", () => {
    render(<Controlled disabled />);

    fireEvent.click(field());
    fireEvent.keyDown(field(), { key: "ArrowDown" });

    expect(field().disabled).toBe(true);
    expect(field().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
