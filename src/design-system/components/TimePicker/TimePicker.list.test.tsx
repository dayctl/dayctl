import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { afterEach, describe, expect, it } from "vitest";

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
  it.each([
    [false, "Next"],
    [true, "Previous"],
  ])("does not steal focus on %s-tab navigation", async (shift, label) => {
    render(
      <>
        <button type="button">Previous</button>
        <Controlled />
        <button type="button">Next</button>
      </>,
    );
    fireEvent.click(field());
    await screen.findByRole("listbox", { name: "Starts time picker" });
    fireEvent.keyDown(field(), { key: "Tab", shiftKey: shift });
    const destination = screen.getByRole("button", { name: label });
    destination.focus();

    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(document.activeElement).toBe(destination);
  });

  it("presents one list of time choices", async () => {
    render(<Controlled />);

    await openPicker();

    expect(screen.getAllByRole("listbox")).toHaveLength(1);
    expect(screen.getAllByRole("option")).toHaveLength(97);
  });

  it("selects a time and keeps focus on the input", async () => {
    render(<Controlled />);

    await openPicker();

    fireEvent.click(option("14:45"));

    expect(committed()).toBe("14:45");

    await waitFor(() => {
      expect(screen.queryByRole("listbox")).toBeNull();
      expect(document.activeElement).toBe(field());
    });

    expect(field().value).toBe("14:45");
  });

  it("closes the picker when selecting the current time", async () => {
    render(<Controlled />);

    await openPicker();

    fireEvent.click(option("09:07"));

    expect(committed()).toBe("09:07");

    await waitFor(() => {
      expect(screen.queryByRole("listbox")).toBeNull();
    });
  });

  it("navigates options without moving focus or committing", async () => {
    render(<Controlled />);

    await openPicker();

    fireEvent.keyDown(field(), { key: "ArrowDown" });

    expect(activeOption()).toBe(option("09:15"));
    expect(document.activeElement).toBe(field());
    expect(committed()).toBe("09:07");

    fireEvent.keyDown(field(), { key: "ArrowUp" });

    expect(activeOption()).toBe(option("09:07"));
  });

  it("commits the active option on Enter", async () => {
    render(<Controlled />);

    await openPicker();

    fireEvent.keyDown(field(), { key: "ArrowDown" });
    fireEvent.keyDown(field(), { key: "Enter" });

    expect(committed()).toBe("09:15");

    await waitFor(() => {
      expect(screen.queryByRole("listbox")).toBeNull();
      expect(document.activeElement).toBe(field());
    });
  });

  it("closes on Escape without committing the active option", async () => {
    render(<Controlled />);

    await openPicker();

    fireEvent.keyDown(field(), { key: "ArrowDown" });
    fireEvent.keyDown(field(), { key: "Escape" });

    expect(committed()).toBe("09:07");

    await waitFor(() => {
      expect(screen.queryByRole("listbox")).toBeNull();
      expect(document.activeElement).toBe(field());
    });
  });

  it.each([false, true])(
    "closes on Tab without preventing native navigation (shift: %s)",
    async (shiftKey) => {
      render(<Controlled />);

      await openPicker();

      fireEvent.keyDown(field(), { key: "ArrowDown" });

      const allowed = fireEvent.keyDown(field(), {
        key: "Tab",
        shiftKey,
      });

      expect(allowed).toBe(true);
      expect(committed()).toBe("09:07");

      await waitFor(() => {
        expect(screen.queryByRole("listbox")).toBeNull();
      });
    },
  );

  it("closes the picker when typing a new time", async () => {
    render(<Controlled />);

    await openPicker();

    fireEvent.change(field(), {
      target: { value: "14:37" },
    });

    expect(committed()).toBe("14:37");

    await waitFor(() => {
      expect(screen.queryByRole("listbox")).toBeNull();
    });
  });

  it("does not navigate beyond the last option", async () => {
    render(<Controlled initialValue="23:45" />);

    await openPicker();

    fireEvent.keyDown(field(), { key: "ArrowDown" });

    expect(activeOption()).toBe(option("23:45"));
  });

  it("does not navigate before the first option", async () => {
    render(<Controlled initialValue="00:00" />);

    await openPicker();

    fireEvent.keyDown(field(), { key: "ArrowUp" });

    expect(activeOption()).toBe(option("00:00"));
  });
});
