import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { EVENT_EDITOR_COMMAND_LINE } from "../../../features/events/keyboard/eventEditorCommandLine";
import { CommandLine } from "./CommandLine";

afterEach(cleanup);

it("supports completion, keyboard selection, and pointer selection", () => {
  const onExecute = vi.fn();
  const onCancel = vi.fn();
  render(
    <CommandLine
      definition={EVENT_EDITOR_COMMAND_LINE}
      onExecute={onExecute}
      onCancel={onCancel}
    />,
  );

  const input = screen.getByRole<HTMLInputElement>("combobox", { name: "Command" });
  expect(screen.getAllByRole("option")).toHaveLength(4);
  fireEvent.keyDown(input, { key: "Tab" });
  expect(input.value).toBe("w ");
  fireEvent.keyDown(input, { key: "ArrowDown" });
  expect(input.getAttribute("aria-activedescendant")).toContain("wq");
  fireEvent.keyDown(input, { key: "Tab" });
  expect(input.value).toBe("wq ");
  fireEvent.keyDown(input, { key: "Enter" });
  expect(onExecute).toHaveBeenCalledWith("wq");
  fireEvent.keyDown(input, { key: "Enter", repeat: true });
  fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
  expect(onExecute).toHaveBeenCalledTimes(1);
  fireEvent.change(input, { target: { value: "q" } });
  fireEvent.click(screen.getByRole("option", { name: /q.*Close editor/ }));
  expect(input.value).toBe("q ");
  fireEvent.keyDown(input, { key: "Enter" });
  expect(onExecute).toHaveBeenLastCalledWith("q");
  expect(onCancel).not.toHaveBeenCalled();
});

it("cancels on Escape and does not execute during IME composition", () => {
  const onExecute = vi.fn();
  const onCancel = vi.fn();
  render(
    <CommandLine
      definition={EVENT_EDITOR_COMMAND_LINE}
      onExecute={onExecute}
      onCancel={onCancel}
    />,
  );

  const input = screen.getByRole<HTMLInputElement>("combobox", { name: "Command" });
  fireEvent.change(input, { target: { value: "w" } });
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  expect(onExecute).not.toHaveBeenCalled();

  fireEvent.keyDown(input, { key: "Escape" });
  expect(onCancel).toHaveBeenCalledOnce();
});

it("recalls earlier commands from an empty line and completes a chosen suggestion", () => {
  const onExecute = vi.fn();
  render(
    <CommandLine
      definition={EVENT_EDITOR_COMMAND_LINE}
      onExecute={onExecute}
      onCancel={vi.fn()}
      history={["w", "wq"]}
    />,
  );

  const input = screen.getByRole<HTMLInputElement>("combobox", { name: "Command" });

  fireEvent.keyDown(input, { key: "ArrowUp" });
  expect(input.value).toBe("wq");
  fireEvent.keyDown(input, { key: "ArrowUp" });
  expect(input.value).toBe("w");
  fireEvent.keyDown(input, { key: "ArrowDown" });
  fireEvent.keyDown(input, { key: "ArrowDown" });
  expect(input.value).toBe("");
  fireEvent.keyDown(input, { key: "ArrowDown" });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(onExecute).not.toHaveBeenCalled();
  expect(input.value).not.toBe("");
});
