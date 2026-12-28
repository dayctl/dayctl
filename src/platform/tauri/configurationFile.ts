import { invoke, isTauri } from "@tauri-apps/api/core";

import type { ConfigurationUpdate } from "../../app/configuration/configurationValues";
import type { ConfigurationData } from "../../app/configuration/configurationValues";

export interface ConfigurationFault {
  code: string;
  message: string;
}

export interface ConfigurationSnapshot {
  file: string;
  text: string | null;
  data: ConfigurationData | null;
  error: ConfigurationFault | null;
  recovered: boolean;
}

export function toConfigurationFault(error: unknown): ConfigurationFault {
  if (typeof error === "object" && error !== null && "message" in error) {
    const code = "code" in error ? String(error.code) : "CONFIG_UNAVAILABLE";

    return { code, message: String(error.message) };
  }

  return { code: "CONFIG_UNAVAILABLE", message: String(error) };
}

export const tauriConfigurationFile = {
  supported: (): boolean => isTauri(),
  read: (): Promise<ConfigurationSnapshot> => invoke("read_configuration"),
  write: (updates: readonly ConfigurationUpdate[]): Promise<ConfigurationSnapshot> =>
    invoke("write_configuration", { updates }),
  replace: (text: string | null): Promise<ConfigurationSnapshot> =>
    invoke("replace_configuration", { text }),
  exportCopy: (): Promise<void> => invoke("export_configuration"),
  open: (): Promise<void> => invoke("open_configuration"),
  reveal: (): Promise<void> => invoke("reveal_configuration"),
};
