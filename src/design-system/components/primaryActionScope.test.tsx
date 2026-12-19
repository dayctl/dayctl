import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { Switch } from "./Switch";

afterEach(cleanup);

it("confirms from a control that handles Enter itself", () => {
  const save = vi.fn();
  render(
    <Dialog open title="Outer" description="d" onOpenChange={() => undefined}>
      <input aria-label="field" onKeyDown={(event) => event.preventDefault()} />
      <Button primary onClick={save}>
        Save
      </Button>
    </Dialog>,
  );
  fireEvent.keyDown(screen.getByLabelText("field"), { key: "Enter", metaKey: true });
  expect(save).toHaveBeenCalledOnce();
});

it("leaves the chord to the innermost dialog", () => {
  const outer = vi.fn();
  const inner = vi.fn();
  render(
    <Dialog open title="Outer" description="d" onOpenChange={() => undefined}>
      <Button primary onClick={outer}>
        Save
      </Button>
      <Dialog open title="Inner" description="d" onOpenChange={() => undefined}>
        <Switch aria-label="switch" checked={false} onCheckedChange={() => undefined} />
        <Button primary onClick={inner}>
          Delete
        </Button>
      </Dialog>
    </Dialog>,
  );
  fireEvent.keyDown(screen.getByLabelText("switch"), { key: "Enter", ctrlKey: true });
  expect(inner).toHaveBeenCalledOnce();
  expect(outer).not.toHaveBeenCalled();
});
