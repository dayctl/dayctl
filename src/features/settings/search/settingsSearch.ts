import { getFixedShortcutGroups } from "./fixedShortcutGroups";
import type { ShortcutReferenceGroup } from "../../../app/keyboard/shortcutGroups";
import type { ShortcutReferenceRow } from "../../../app/keyboard/shortcutGroups";
import { matchesShortcutQuery } from "../../../app/keyboard/shortcutQuery";
import {
  formatSequence,
  getCommandMeta,
  getSequences,
  isApplicable,
  KEYMAP_COMMAND_IDS,
} from "../../../app/keyboard/keymap";
import type { KeyboardProfile, KeymapOverrides } from "../../../app/keyboard/keymap";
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
  keymap: KeymapOverrides = {},
  profile: KeyboardProfile = "standard",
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

  const profiles: KeyboardProfile[] = [profile, profile === "vim" ? "standard" : "vim"];

  const editable = profiles.flatMap((current) =>
    KEYMAP_COMMAND_IDS.flatMap((command): SettingsSearchResult[] => {
      const meta = getCommandMeta(command);
      const sequences = getSequences(current, keymap, command);

      if (!meta || !isApplicable(current, command)) return [];

      const text = current === profile ? `${meta.group} ${meta.description}` : "";

      if (!matchesShortcutQuery(query, text, sequences, current === "vim")) return [];

      return [
        {
          id: `keymap-${current}-${command}`,
          section: "keyboard",
          group: `${current === "vim" ? "Vim" : "Standard"} · ${meta.group}`,
          label: meta.description,
          shortcut: sequences.map((sequence) => formatSequence(sequence)).join(", ") || undefined,
          keymap: { profile: current, command },
        },
      ];
    }),
  );

  const fixed = getFixedShortcutGroups(profile).flatMap((group) =>
    group.rows
      .filter((row) => matchesShortcutQuery(query, `${group.name} ${row.description}`, [row.keys]))
      .map((row) => ({
        id: getShortcutSearchId(group, row),
        section: "keyboard" as const,
        group: group.name,
        label: row.description,
        shortcut: row.keys,
      })),
  );

  const startsWithQuery = ({ label }: SettingsSearchResult) =>
    Number(normalize(label).startsWith(normalizedQuery));

  return [...settings, ...editable, ...fixed].sort(
    (first, second) => startsWithQuery(second) - startsWithQuery(first),
  );
}
