import { hasLegacyPreferences, readStoredPreferences } from "../preferences/preferences";
import { classifyUpdate } from "./updatePolicy";
import type { UpdateDismissal } from "./updateNotice";

const DISMISSAL_KEY = "dayctl.update-dismissal";
const VERSION_KEY = "dayctl.last-version";
const PREFERENCES_AT_LAUNCH = readStoredPreferences();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    return;
  }
}

export function readDismissal(): UpdateDismissal | null {
  try {
    const value = JSON.parse(read(DISMISSAL_KEY) ?? "null") as Partial<UpdateDismissal> | null;

    return typeof value?.version === "string" && typeof value.stage === "number"
      ? { version: value.version, stage: value.stage }
      : null;
  } catch {
    return null;
  }
}

export function writeDismissal(dismissal: UpdateDismissal | null): void {
  write(DISMISSAL_KEY, dismissal && JSON.stringify(dismissal));
}

export function recordInstalledVersion(
  version: string,
  preferencesAtLaunch: unknown = PREFERENCES_AT_LAUNCH,
): boolean {
  const previous = read(VERSION_KEY);

  if (previous !== version) write(VERSION_KEY, version);

  return previous === null
    ? hasLegacyPreferences(preferencesAtLaunch)
    : classifyUpdate(previous, version) !== null;
}
