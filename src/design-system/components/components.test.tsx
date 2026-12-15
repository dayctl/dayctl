import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MoreHorizontal } from "lucide-react";
import { afterEach, expect, it } from "vitest";
import { Button, Checkbox, Dialog, DropdownMenu, Switch } from ".";

afterEach(() => {
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.removeAttribute("data-color-mode");
});

it("keeps disabled buttons unavailable to pointer and keyboard activation", () => {
  render(<Button disabled>Save</Button>);

  expect(screen.getByRole("button", { name: "Save" }).hasAttribute("disabled")).toBe(true);
});

it("updates checked state for checkbox and switch", () => {
  render(
    <>
      <Checkbox aria-label="Show weekends" />
      <Switch aria-label="Use 24-hour time" />
    </>,
  );

  const checkbox = screen.getByRole("checkbox", { name: "Show weekends" });
  fireEvent.click(checkbox);
  expect(checkbox.getAttribute("aria-checked")).toBe("true");

  const toggle = screen.getByRole("switch", { name: "Use 24-hour time" });
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-checked")).toBe("true");
});

it("opens a portaled dialog and dismisses it with Escape", async () => {
  render(
    <Dialog trigger="Open details" title="Details" description="Dialog description">
      Dialog body
    </Dialog>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Open details" }));
  const dialog = await screen.findByRole("dialog", { name: "Details" });
  expect(dialog.textContent).toContain("Dialog body");
  fireEvent.keyDown(dialog, { key: "Escape" });

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("opens a portaled menu from the keyboard", async () => {
  render(<DropdownMenu label="Actions" items={[{ label: "Undo" }, { label: "Redo" }]} />);

  const trigger = screen.getByRole("button", { name: "Actions" });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "ArrowDown" });

  expect(await screen.findByRole("menuitem", { name: "Undo" })).toBeTruthy();
});

it("supports an accessible icon trigger and disabled destructive actions", async () => {
  render(
    <DropdownMenu
      icon={MoreHorizontal}
      triggerAriaLabel="Account actions"
      items={[
        { label: "Reconnect", disabled: true },
        { label: "Disconnect", destructive: true },
      ]}
    />,
  );

  const trigger = screen.getByRole("button", { name: "Account actions" });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  const reconnect = await screen.findByRole("menuitem", { name: "Reconnect" });
  expect(reconnect.getAttribute("data-disabled")).toBe("");
  expect(screen.getByRole("menuitem", { name: "Disconnect" }).className).toContain("text-danger");
});

it("allows custom dialog actions without an extra Close button", async () => {
  render(
    <Dialog
      trigger="Disconnect account"
      title="Confirm disconnect"
      description="Downloaded data will be removed."
      showCloseButton={false}
    >
      <button type="button">Cancel</button>
      <button type="button">Disconnect</button>
    </Dialog>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Disconnect account" }));
  await screen.findByRole("dialog", { name: "Confirm disconnect" });
  expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Disconnect" })).toBeTruthy();
});
