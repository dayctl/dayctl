import { readStoredValue, writeStoredValue } from "../../shared/storedValue";
import type { StartupWorkspace } from "../preferences/taskPreferences";
import type { WorkspaceId } from "./workspace.types";

const WORKSPACE_STORAGE_KEY = "dayctl.workspace.v1";

export function loadStartupWorkspace(preference: StartupWorkspace): WorkspaceId {
  if (preference !== "last") return preference;

  return readStoredValue(WORKSPACE_STORAGE_KEY) === "tasks" ? "tasks" : "calendar";
}

export function saveLastWorkspace(id: WorkspaceId): void {
  writeStoredValue(WORKSPACE_STORAGE_KEY, id);
}
