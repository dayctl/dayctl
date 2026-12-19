import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Button, Dialog, PrimaryActionHintContext } from ".";

afterEach(cleanup);

function setup(primary = vi.fn(), props: { disabled?: boolean; busy?: boolean } = {}) {
  render(
    <Dialog open title="Confirm" description="Body">
      <input aria-label="Name" />
      <Button
        primary
        disabled={props.disabled}
        aria-busy={props.busy || undefined}
        onClick={primary}
      >
        Save
      </Button>
    </Dialog>,
  );
  return { primary, input: screen.getByLabelText("Name") };
}

describe("primary action shortcut", () => {
  it("clicks the primary button from Command or Control + Enter", () => {
    const { primary, input } = setup();
    fireEvent.keyDown(input, { key: "Enter", metaKey: true });
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
    expect(primary).toHaveBeenCalledTimes(2);
  });

  it("leaves plain, shifted and alternate Enter alone", () => {
    const { primary, input } = setup();
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.keyDown(input, { key: "Enter", metaKey: true, shiftKey: true });
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true, altKey: true });
    expect(primary).not.toHaveBeenCalled();
  });

  it("does nothing while the primary button is disabled or busy", () => {
    const disabled = setup(vi.fn(), { disabled: true });
    fireEvent.keyDown(disabled.input, { key: "Enter", metaKey: true });
    expect(disabled.primary).not.toHaveBeenCalled();
    cleanup();
    const busy = setup(vi.fn(), { busy: true });
    fireEvent.keyDown(busy.input, { key: "Enter", metaKey: true });
    expect(busy.primary).not.toHaveBeenCalled();
  });

  it("ignores key repeat and IME composition", () => {
    const { primary, input } = setup();
    fireEvent.keyDown(input, { key: "Enter", metaKey: true, repeat: true });
    fireEvent.keyDown(input, { key: "Enter", metaKey: true, isComposing: true });
    fireEvent.keyDown(input, { key: "Process", keyCode: 229, metaKey: true });
    expect(primary).not.toHaveBeenCalled();
  });

  it("lets only the innermost dialog confirm", () => {
    const outer = vi.fn();
    const inner = vi.fn();
    render(
      <Dialog open title="Outer" description="Outer body">
        <Button primary onClick={outer}>
          Outer save
        </Button>
        <Dialog open title="Inner" description="Inner body">
          <input aria-label="Inner field" />
          <Button primary onClick={inner}>
            Inner save
          </Button>
        </Dialog>
      </Dialog>,
    );
    fireEvent.keyDown(screen.getByLabelText("Inner field"), { key: "Enter", metaKey: true });
    expect(inner).toHaveBeenCalledOnce();
    expect(outer).not.toHaveBeenCalled();
  });

  it("does not let the chord reach outside listeners", () => {
    const outside = vi.fn();
    window.addEventListener("keydown", outside);
    const { input } = setup();
    fireEvent.keyDown(input, { key: "Enter", metaKey: true });
    window.removeEventListener("keydown", outside);
    expect(outside).not.toHaveBeenCalled();
  });

  it("shows the platform hint on the primary button unless hints are off", () => {
    setup();
    expect(screen.getByRole("button", { name: "Save" }).textContent).toMatch(/(⌘|Ctrl) ↵/);
    cleanup();
    render(
      <PrimaryActionHintContext.Provider value={false}>
        <Button primary>Save</Button>
      </PrimaryActionHintContext.Provider>,
    );
    expect(screen.getByRole("button", { name: "Save" }).textContent).toBe("Save");
  });
});
