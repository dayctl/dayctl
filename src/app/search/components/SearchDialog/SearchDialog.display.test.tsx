import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SearchDialog } from "./SearchDialog";

import { RESULTS, setup, requireInput, prepareTests } from "./SearchDialog.testSupport";

prepareTests();

describe("SearchDialog", () => {
  it("does not render a closed dialog", () => {
    setup({ open: false });

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("renders an accessible search dialog", () => {
    setup();

    expect(
      screen.getByRole("dialog", {
        name: "Search events",
      }),
    ).toBeTruthy();

    expect(requireInput()).toBeTruthy();

    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("focuses the search input on open", () => {
    setup();

    expect(document.activeElement).toBe(requireInput());
  });

  it("renders event and command groups", () => {
    setup();

    expect(screen.getByRole("group", { name: "Events" })).toBeTruthy();

    expect(screen.getByRole("group", { name: "Application" })).toBeTruthy();
  });

  it("updates the controlled search query", () => {
    const { props } = setup();

    fireEvent.change(requireInput(), {
      target: { value: "meeting" },
    });

    expect(props.onQueryChange).toHaveBeenCalledWith("meeting");
  });

  it("preserves input focus during navigation", () => {
    setup();

    fireEvent.keyDown(requireInput(), {
      key: "ArrowDown",
    });

    expect(document.activeElement).toBe(requireInput());
  });

  it("closes on Escape", () => {
    const { props } = setup();

    fireEvent.keyDown(requireInput(), {
      key: "Escape",
    });

    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("closes with the close button", () => {
    const { props } = setup();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Close search",
      }),
    );

    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("clears the query and restores input focus", () => {
    const { props } = setup({
      query: "meeting",
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: "Clear search",
      }),
    );

    expect(props.onQueryChange).toHaveBeenCalledWith("");

    expect(document.activeElement).toBe(requireInput());
  });

  it("keeps commands usable while local event loading is in progress", () => {
    const { props } = setup({
      loading: true,
    });

    expect(screen.getByText("Loading local events…")).toBeTruthy();

    expect(screen.getAllByRole("option")).toHaveLength(3);

    fireEvent.keyDown(requireInput(), {
      key: "Enter",
    });

    expect(props.onSelect).toHaveBeenCalledWith(RESULTS[0]);
  });

  it("keeps command results available when event loading fails", () => {
    const { props } = setup({
      error: "Unable to load events.",
    });

    expect(screen.getByRole("status").textContent).toBe("Unable to load events.");

    expect(screen.getAllByRole("option")).toHaveLength(3);

    fireEvent.keyDown(requireInput(), {
      key: "Enter",
    });

    expect(props.onSelect).toHaveBeenCalledWith(RESULTS[0]);
  });

  it("handles results changing while the dialog is open", () => {
    const { props, rerender } = setup();

    fireEvent.keyDown(requireInput(), {
      key: "ArrowDown",
    });

    rerender(<SearchDialog {...props} results={[RESULTS[2]]} />);

    const option = screen.getByRole("option");

    expect(option.getAttribute("aria-selected")).toBe("true");

    expect(requireInput().getAttribute("aria-activedescendant")).toBe(option.id);
  });
});
