import {
  getShortcutGroups,
  type ShortcutReferenceGroup,
  type ShortcutReferenceRow,
} from "../../../app/keyboard/shortcutReference";
import { searchShortcutGroups } from "../../../app/keyboard/shortcutSearch";
import { SETTINGS_SECTIONS } from "../settingsSections";
import type { SettingsSearchEntry, SettingsSearchResult } from "./settingsSearch.types";

function normalize(value: string): string {
  return value.normalize("NFKC").trim().toLowerCase();
}

export function getShortcutSearchId(
  group: ShortcutReferenceGroup,
  row: ShortcutReferenceRow,
): string {
  const identity = [group.context, group.name, row.keys, row.description, ...row.modes].join(
    "\u001f",
  );
  return `shortcut-${Array.from(identity, (character) => character.codePointAt(0)!.toString(16)).join("-")}`;
}

export function searchSettings(
  entries: readonly SettingsSearchEntry[],
  query: string,
  shortcutGroups = getShortcutGroups(),
): SettingsSearchResult[] {
  const normalizedQuery = normalize(query);

  if (!normalizedQuery) {
    return [];
  }

  const tokens = normalizedQuery.split(/\s+/);

  const settings = entries.filter((entry) => {
    const section = SETTINGS_SECTIONS.find((section) => section.id === entry.section);

    const searchableText = normalize(
      [
        section?.label,
        entry.group,
        entry.label,
        entry.description,
        ...(entry.keywords ?? []),
        ...(entry.options ?? []),
      ].join(" "),
    );

    return tokens.every((token) => searchableText.includes(token));
  });

  const groups = searchShortcutGroups(shortcutGroups, query);

  const shortcuts: SettingsSearchResult[] = groups.flatMap((group) =>
    group.rows.map((row) => ({
      id: getShortcutSearchId(group, row),
      section: "keyboard",
      group: group.name,
      label: row.description,
      shortcut: row.keys,
    })),
  );

  return [...settings, ...shortcuts];
}
