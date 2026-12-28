import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  flush,
  setup,
  press,
  selectedDay,
  status,
  prepareTests,
} from "./CalendarKeyboard.testSupport";

prepareTests();

describe("command line and help", () => {
  it("runs a validated command and returns to Normal mode", async () => {
    await setup();

    press(":");
    expect(status()).toBe("COMMAND");
    const input = screen.getByLabelText("Calendar command");

    fireEvent.change(input, { target: { value: "month" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(screen.getByRole("region", { name: "Month calendar" })).toBeTruthy();
    expect(status()).toBe("NORMAL");
  });

  it("reports invalid input, keeps the line open and cancels with Escape", async () => {
    await setup();

    press(":");
    const input = screen.getByLabelText("Calendar command");

    fireEvent.change(input, { target: { value: "goto 2026-13-40" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByRole("status", { name: "" }).textContent).toContain("YYYY-MM-DD");

    fireEvent.keyDown(input, { key: "Escape" });

    expect(screen.queryByLabelText("Calendar command")).toBeNull();
    expect(status()).toBe("NORMAL");
    expect(selectedDay()).toBe("2026-12-07");
  });

  it("offers keyboard suggestions", async () => {
    await setup();

    press(":");
    const input = screen.getByLabelText("Calendar command");

    fireEvent.change(input, { target: { value: "w" } });
    expect(screen.getAllByRole("option", { name: /week/ }).length).toBeGreaterThan(0);
    fireEvent.keyDown(input, { key: "Tab" });

    expect((input as HTMLInputElement).value).toBe("week ");
  });

  it("opens the generated shortcut reference with ? and :help", async () => {
    await setup();

    press("?");
    expect(screen.getByRole("region", { name: "Other shortcuts" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getAllByText("Select whole days").length).toBeGreaterThan(0);
    press("Escape");
    await flush();
    expect(screen.queryByRole("region", { name: "Other shortcuts" })).toBeNull();

    press(":");
    fireEvent.change(screen.getByLabelText("Calendar command"), { target: { value: "help" } });
    fireEvent.keyDown(screen.getByLabelText("Calendar command"), { key: "Enter" });

    expect(screen.getByRole("region", { name: "Other shortcuts" })).toBeTruthy();
  });

  it("routes the help binding and command to Settings keyboard shortcuts", async () => {
    await setup();
    press("?");

    expect(screen.getByRole("region", { name: "Other shortcuts" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: "Keyboard" })).toBeTruthy();

    press("Escape");
    await flush();
    press(":");
    fireEvent.change(screen.getByLabelText("Calendar command"), { target: { value: "help" } });
    fireEvent.keyDown(screen.getByLabelText("Calendar command"), { key: "Enter" });

    expect(screen.getByRole("heading", { level: 3, name: "Keyboard" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Other shortcuts" })).toBeTruthy();
  });
});
