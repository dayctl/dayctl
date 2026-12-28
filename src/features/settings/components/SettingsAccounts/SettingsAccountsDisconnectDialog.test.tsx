import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { SettingsAccountsDisconnectDialog } from "./SettingsAccountsDisconnectDialog";

afterEach(cleanup);

function show(unsent: number) {
  const onConfirm = vi.fn();
  render(
    <SettingsAccountsDisconnectDialog
      provider="caldav"
      unsent={unsent}
      open
      busy={false}
      cancellable={false}
      onOpenChange={() => undefined}
      onConfirm={onConfirm}
      onCancel={() => undefined}
    />,
  );
  return onConfirm;
}

it("warns about unsent changes before they are discarded", () => {
  const onConfirm = show(2);
  expect(screen.getByRole("alert").textContent).toBe(
    "2 changes have not been sent. Disconnecting discards them permanently.",
  );
  expect(onConfirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Discard and disconnect" }));
  expect(onConfirm).toHaveBeenCalledOnce();
});

it("shows no warning when everything was sent", () => {
  show(0);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("button", { name: "Disconnect" })).toBeTruthy();
});
