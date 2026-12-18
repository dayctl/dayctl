import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { getAppInfo } from "../../platform/tauri/appInfo";
import { ApplicationInfoScreen } from "./ApplicationInfoScreen";

vi.mock("../../platform/tauri/appInfo", () => ({ getAppInfo: vi.fn() }));

beforeEach(() => vi.resetAllMocks());

it("shows name and version returned by the native application", async () => {
  vi.mocked(getAppInfo).mockResolvedValue({
    name: "dayctl",
    version: "0.1.0",
    platform: "other",
  });

  render(<ApplicationInfoScreen />);

  expect(await screen.findByText("Version 0.1.0")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "dayctl" })).toBeTruthy();
});

it("shows a safe message when native information cannot be loaded", async () => {
  vi.mocked(getAppInfo).mockRejectedValue({ code: "APP_INFO_FAILED", message: "private detail" });

  render(<ApplicationInfoScreen />);

  expect((await screen.findByRole("alert")).textContent).toBe(
    "Application information could not be loaded.",
  );
  expect(screen.queryByText("private detail")).toBeNull();
});
