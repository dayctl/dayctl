import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { UpdateContext } from "../../app/updates/updateContext";
import type { UpdateController } from "../../app/updates/updateContext";
import { UpdateSnackbar } from "./UpdateSnackbar";

function renderAvailable(notes: string | null, kind: "patch" | "minor" | "major" = "minor") {
  const value: UpdateController = {
    supported: true,
    state: {
      status: "available",
      update: { currentVersion: "0.1.4", version: "0.2.0", kind, notes },
    },
    dismissed: false,
    check: vi.fn(() => Promise.resolve()),
    download: vi.fn(() => Promise.resolve()),
    install: vi.fn(() => Promise.resolve(false)),
    retryActivation: vi.fn(() => Promise.resolve(false)),
    registerInstallSafety: vi.fn(() => () => undefined),
    requestQuit: vi.fn(() => Promise.resolve()),
    dismiss: vi.fn(),
  };
  return render(
    <UpdateContext.Provider value={value}>
      <UpdateSnackbar />
    </UpdateContext.Provider>,
  );
}

it("shows bounded release notes for approval-required updates as plain text", () => {
  renderAvailable("<img src=x onerror=alert(1)>\n- Added: New view");
  fireEvent.click(screen.getByRole("button", { name: "What’s new" }));
  expect(screen.getByRole("heading", { name: "What’s new in 0.2.0" })).toBeTruthy();
  expect(document.querySelector("img")).toBeNull();
  expect(screen.getByRole("dialog").textContent).toContain(
    "<img src=x onerror=alert(1)>\n- Added: New view",
  );
});

it("hides unavailable or oversized notes and keeps patch notices quiet", () => {
  renderAvailable(null);
  expect(screen.queryByRole("button", { name: "What’s new" })).toBeNull();
  cleanup();
  renderAvailable("x".repeat(6001));
  expect(screen.queryByRole("button", { name: "What’s new" })).toBeNull();
  cleanup();
  renderAvailable("Patch notes", "patch");
  expect(screen.queryByRole("complementary", { name: "Application update" })).toBeNull();
});
