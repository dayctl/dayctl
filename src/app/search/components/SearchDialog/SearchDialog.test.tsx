import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SearchDialog } from "./SearchDialog";

import type { SearchDialogProps, SearchResult } from "./searchDialog.types";

const RESULTS: readonly SearchResult[] = [
  {
    kind: "event",
    id: "event-1",
    title: "Development meeting",
    subtitle: "9 Dec · 09:00 · Work",
    color: "#64748b",
  },
  {
    kind: "event",
    id: "event-2",
    title: "Team meeting",
    subtitle: "10 Dec · 14:00 · Personal",
  },
  {
    kind: "command",
    id: "settings.open",
    title: "Open settings",
    group: "Application",
    shortcut: "⌘,",
  },
];

function setup(overrides: Partial<SearchDialogProps> = {}) {
  const props: SearchDialogProps = {
    open: true,
    mode: "search",
    query: "",
    results: RESULTS,
    onQueryChange: vi.fn(),
    onOpenChange: vi.fn(),
    onSelect: vi.fn(),
    ...overrides,
  };

  const view = render(<SearchDialog {...props} />);

  return {
    ...view,
    props,
    input: screen.queryByRole("combobox"),
  };
}

function requireInput() {
  return screen.getByRole("combobox");
}

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );

  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );

  vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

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

  it("selects the first result by default", () => {
    setup();

    const [first] = screen.getAllByRole("option");

    expect(first.getAttribute("aria-selected")).toBe("true");

    expect(requireInput().getAttribute("aria-activedescendant")).toBe(first.id);
  });

  it("updates the controlled search query", () => {
    const { props } = setup();

    fireEvent.change(requireInput(), {
      target: { value: "meeting" },
    });

    expect(props.onQueryChange).toHaveBeenCalledWith("meeting");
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

  it("preserves input focus during navigation", () => {
    setup();

    fireEvent.keyDown(requireInput(), {
      key: "ArrowDown",
    });

    expect(document.activeElement).toBe(requireInput());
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
