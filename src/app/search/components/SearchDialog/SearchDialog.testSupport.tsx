import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { SearchDialog } from "./SearchDialog";
import type { SearchDialogProps, SearchResult } from "./searchDialog.types";

export const RESULTS: readonly SearchResult[] = [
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

export function setup(overrides: Partial<SearchDialogProps> = {}) {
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

export function requireInput() {
  return screen.getByRole("combobox");
}

export function prepareTests() {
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
}
