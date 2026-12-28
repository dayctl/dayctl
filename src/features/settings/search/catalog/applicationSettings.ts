import { SETTINGS_SEARCH_IDS } from "../settingsSearchIds";
import { definition } from "./settingsDefinition";
import type { SearchDefinition } from "./settingsDefinition";

const advanced = true;

export const APPLICATION_SETTINGS: readonly SearchDefinition[] = [
  definition(SETTINGS_SEARCH_IDS.configurationFile, "configuration", "File", "Configuration file", {
    advanced,
    keywords: ["toml", "config", "dotfile", "open", "reload"],
  }),
  definition(
    SETTINGS_SEARCH_IDS.configurationImport,
    "configuration",
    "Transfer",
    "Import settings",
    {
      advanced,
      keywords: ["toml", "config", "restore"],
    },
  ),
  definition(
    SETTINGS_SEARCH_IDS.configurationExport,
    "configuration",
    "Transfer",
    "Export settings",
    {
      advanced,
      keywords: ["toml", "config", "backup"],
    },
  ),
  definition(
    SETTINGS_SEARCH_IDS.configurationReset,
    "configuration",
    "Reset",
    "Reset all settings",
    {
      advanced,
      keywords: ["defaults", "toml", "config"],
    },
  ),
  definition(SETTINGS_SEARCH_IDS.automaticPatches, "about", "Updates", "Automatic patches", {
    description: "Download patch updates automatically.",
    keywords: ["automatic patch updates"],
  }),
  definition(SETTINGS_SEARCH_IDS.showWhatsNew, "about", "Updates", "Show what’s new", {
    description: "Offer the release notes once after an update.",
    keywords: ["release notes", "what's new", "changelog"],
    advanced: true,
  }),
  definition(SETTINGS_SEARCH_IDS.releaseChannel, "about", "Updates", "Release channel", {
    keywords: ["stable"],
  }),
  definition(SETTINGS_SEARCH_IDS.checkUpdates, "about", "Updates", "Check for updates", {
    keywords: ["update"],
  }),
  definition(SETTINGS_SEARCH_IDS.changelog, "about", "About", "Changelog", {
    keywords: ["release notes", "what's new"],
  }),
  definition(SETTINGS_SEARCH_IDS.website, "about", "About", "Website", {
    keywords: ["homepage", "download"],
  }),
  definition(SETTINGS_SEARCH_IDS.privacyPolicy, "about", "About", "Privacy Policy", {
    keywords: ["data", "google", "legal"],
  }),
  definition(SETTINGS_SEARCH_IDS.repository, "about", "About", "GitHub repository", {
    keywords: ["source code", "project"],
  }),
  definition(SETTINGS_SEARCH_IDS.licenses, "about", "About", "Licenses", {
    keywords: ["legal", "third party", "notices"],
  }),
];
