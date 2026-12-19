import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { useRegionCycle } from "./useRegionCycle";

function Harness({ modal = false }: { modal?: boolean }) {
  useRegionCycle();

  return (
    <>
      <header data-keyboard-region="toolbar">
        <button>toolbar</button>
      </header>
      <aside data-keyboard-region="sidebar">
        <button>first</button>
        <button>second</button>
      </aside>
      <main data-keyboard-region="workspace" tabIndex={-1}>
        grid
      </main>
      {modal && <div role="dialog" aria-modal="true" />}
    </>
  );
}

afterEach(cleanup);

it("cycles regions with F6, remembers the last focus in each and reverses with Shift+F6", () => {
  render(<Harness />);
  screen.getByText("toolbar").focus();

  fireEvent.keyDown(window, { key: "F6" });
  expect(document.activeElement).toBe(screen.getByText("first"));
  screen.getByText("second").focus();

  fireEvent.keyDown(window, { key: "F6" });
  expect(document.activeElement).toBe(screen.getByRole("main"));

  fireEvent.keyDown(window, { key: "F6", shiftKey: true });
  expect(document.activeElement).toBe(screen.getByText("second"));

  fireEvent.keyDown(window, { key: "F6", shiftKey: true });
  expect(document.activeElement).toBe(screen.getByText("toolbar"));
});

it("never leaves a modal dialog", () => {
  render(<Harness modal />);
  screen.getByText("toolbar").focus();
  fireEvent.keyDown(window, { key: "F6" });

  expect(document.activeElement).toBe(screen.getByText("toolbar"));
});
