import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { RESULTS, setup, requireInput, prepareTests } from "./SearchDialog.testSupport";

prepareTests();

describe("SearchDialog", () => {
  it("selects the first result by default", () => {
    setup();

    const [first] = screen.getAllByRole("option");

    expect(first.getAttribute("aria-selected")).toBe("true");

    expect(requireInput().getAttribute("aria-activedescendant")).toBe(first.id);
  });

  it("moves selection with ArrowDown", () => {
    setup();

    fireEvent.keyDown(requireInput(), {
      key: "ArrowDown",
    });

    const [, second] = screen.getAllByRole("option");

    expect(second.getAttribute("aria-selected")).toBe("true");
  });

  it("wraps selection from the first to the last result", () => {
    setup();

    fireEvent.keyDown(requireInput(), {
      key: "ArrowUp",
    });

    const options = screen.getAllByRole("option");
    const last = options[options.length - 1];

    expect(last.getAttribute("aria-selected")).toBe("true");
  });

  it("wraps selection from the last to the first result", () => {
    setup();

    fireEvent.keyDown(requireInput(), {
      key: "ArrowUp",
    });

    fireEvent.keyDown(requireInput(), {
      key: "ArrowDown",
    });

    const [first] = screen.getAllByRole("option");

    expect(first.getAttribute("aria-selected")).toBe("true");
  });

  it("selects the active result with Enter", () => {
    const { props } = setup();

    fireEvent.keyDown(requireInput(), {
      key: "Enter",
    });

    expect(props.onSelect).toHaveBeenCalledWith(RESULTS[0]);
  });

  it("selects a command after keyboard navigation", () => {
    const { props } = setup();

    fireEvent.keyDown(requireInput(), {
      key: "ArrowUp",
    });

    fireEvent.keyDown(requireInput(), {
      key: "Enter",
    });

    expect(props.onSelect).toHaveBeenCalledWith(RESULTS[2]);
  });

  it("selects a result on click", () => {
    const { props } = setup();

    fireEvent.click(
      screen.getByRole("option", {
        name: /Team meeting/,
      }),
    );

    expect(props.onSelect).toHaveBeenCalledWith(RESULTS[1]);
  });

  it("does not select a result on repeated Enter", () => {
    const { props } = setup();

    fireEvent.keyDown(requireInput(), {
      key: "Enter",
      repeat: true,
    });

    expect(props.onSelect).not.toHaveBeenCalled();
  });

  it("does not select a result during IME composition", () => {
    const { props } = setup();

    fireEvent.keyDown(requireInput(), {
      key: "Enter",
      isComposing: true,
      keyCode: 229,
    });

    expect(props.onSelect).not.toHaveBeenCalled();
  });

  it("resets selection when the query changes", () => {
    setup();

    fireEvent.keyDown(requireInput(), {
      key: "ArrowDown",
    });

    fireEvent.change(requireInput(), {
      target: { value: "development" },
    });

    const [first] = screen.getAllByRole("option");

    expect(first.getAttribute("aria-selected")).toBe("true");
  });

  it("renders an empty state without selectable results", () => {
    const { props } = setup({
      query: "nonexistent",
      results: [],
    });

    expect(screen.getByText("No results found")).toBeTruthy();

    expect(screen.queryAllByRole("option")).toHaveLength(0);

    expect(requireInput().getAttribute("aria-activedescendant")).toBeNull();

    fireEvent.keyDown(requireInput(), {
      key: "Enter",
    });

    expect(props.onSelect).not.toHaveBeenCalled();
  });
});
