const MIGRATED_STORAGE_KEY = "dayctl.configuration.migrated";

export function hasMigratedPreferences(): boolean {
  try {
    return localStorage.getItem(MIGRATED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function markPreferencesMigrated(): void {
  try {
    localStorage.setItem(MIGRATED_STORAGE_KEY, "1");
  } catch {
    return;
  }
}
