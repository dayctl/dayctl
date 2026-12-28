import { invoke } from "@tauri-apps/api/core";
import { beforeEach, expect, it, vi } from "vitest";
import { getAppInfo } from "./appInfo";
import type { IpcError } from "./appInfo";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

beforeEach(() => vi.resetAllMocks());

it("invokes the typed native application information command", async () => {
  const appInfo = { name: "dayctl", version: "0.1.0", platform: "macos" as const };
  vi.mocked(invoke).mockResolvedValue(appInfo);

  await expect(getAppInfo()).resolves.toEqual(appInfo);
  expect(invoke).toHaveBeenCalledWith("get_app_info");
});

it("preserves structured IPC failures", async () => {
  const error: IpcError = {
    code: "APP_INFO_FAILED",
    message: "Unable to read application information",
  };
  vi.mocked(invoke).mockRejectedValue(error);

  await expect(getAppInfo()).rejects.toEqual(error);
});
