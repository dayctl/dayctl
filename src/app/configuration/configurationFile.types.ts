import type { RefObject } from "react";

import type { ConfigurationFault } from "../../platform/tauri/configurationFile";
import type { Preferences } from "../preferences/preferenceDefaults";
import type { ConfigurationIssue } from "./configurationIssues";
import type { ConfigurationUpdate } from "./configurationValues";

export type ConfigurationMessage =
  | { type: "request" }
  | { type: "changed"; updates: readonly ConfigurationUpdate[] }
  | { type: "saved"; updates: readonly ConfigurationUpdate[] }
  | { type: "replaced" };

export interface ConfigurationState {
  file: string | null;
  error: ConfigurationFault | null;
  issues: readonly ConfigurationIssue[];
  recovered: boolean;
  unsaved: boolean;
}

export interface ConfigurationFileController extends ConfigurationState {
  supported: boolean;
  reload: () => Promise<void>;
  open: () => Promise<void>;
  reveal: () => Promise<void>;
  exportFile: () => Promise<void>;
  importText: (text: string) => Promise<void>;
  reset: () => Promise<void>;
  resetKey: (path: readonly string[]) => void;
  persist: (
    changed: readonly (keyof Preferences)[],
    previous: Preferences,
    next: Preferences,
  ) => void;
}

export interface ConfigurationFileOptions {
  latest: RefObject<Preferences>;
  apply: (preferences: Preferences) => void;
}
