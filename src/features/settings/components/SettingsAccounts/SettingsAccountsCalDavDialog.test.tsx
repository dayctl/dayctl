import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SettingsAccountsCalDavDialog } from "./SettingsAccountsCalDavDialog";

afterEach(cleanup);

function setup(connected: boolean, error: string | null = null) {
  const onSubmit = vi.fn().mockResolvedValue(connected);
  const onClose = vi.fn();
  render(
    <SettingsAccountsCalDavDialog
      initial={{ url: "https://dav.example.com", username: "person" }}
      busy={false}
      error={error}
      onClose={onClose}
      onSubmit={onSubmit}
    />,
  );
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "app-password" } });
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));
  return { onSubmit, onClose };
}

describe("CalDAV account dialog", () => {
  it("submits the login and closes once connected", async () => {
    const { onSubmit, onClose } = setup(true);

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith({
      url: "https://dav.example.com",
      username: "person",
      password: "app-password",
    });
    expect(screen.getByLabelText("Password").getAttribute("type")).toBe("password");
  });

  it("stays open and explains a failure", async () => {
    const { onClose } = setup(false, "The server rejected the user name or password.");

    expect((await screen.findByRole("alert")).textContent).toContain("rejected");
    expect(onClose).not.toHaveBeenCalled();
  });
});
