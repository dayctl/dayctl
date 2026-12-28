import { preferencesToUpdates } from "./configurationDocument";
import { patchConfiguration } from "./configurationValues";
import type { ConfigurationData } from "./configurationValues";

import { DEFAULT_PREFERENCES } from "../preferences/preferenceDefaults";
import type { Preferences } from "../preferences/preferenceDefaults";

export const everyKey = Object.keys(DEFAULT_PREFERENCES) as (keyof Preferences)[];

export const CURRENT: ConfigurationData = { schema_version: 2 };

export function save(next: Preferences, data = CURRENT, previous = DEFAULT_PREFERENCES) {
  return preferencesToUpdates(everyKey, previous, next).reduce(patchConfiguration, data);
}
