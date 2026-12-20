import {
  findConflicts,
  formatSequence,
  getCommandMeta,
  getDefaultSequences,
  getSequences,
  isApplicable,
  KEYMAP_COMMAND_IDS,
} from "../../../../app/keyboard/keymap";
import type { KeyboardProfile, KeymapOverrides } from "../../../../app/keyboard/keymap";

export const KEYMAP_TARGET_EVENT = "dayctl:keymap-target";

export type KeymapFilter = "all" | "customized" | "unassigned" | "conflicting";

export type Slot = number | "new";

export interface Edit {
  id: string;
  slot: Slot;
}

export interface Conflict extends Edit {
  sequence: string;
  commands: string[];
}

function same(left: readonly string[], right: readonly string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

export function withSequences(
  keymap: KeymapOverrides,
  profile: KeyboardProfile,
  id: string,
  sequences: readonly string[],
): KeymapOverrides {
  const rest = Object.fromEntries(
    Object.entries(keymap[profile] ?? {}).filter(([key]) => key !== id),
  );

  return {
    ...keymap,
    [profile]: same(sequences, getDefaultSequences(profile, id))
      ? rest
      : { ...rest, [id]: sequences },
  };
}

function clashes(sequence: string, other: string) {
  const left = sequence.split(" ");
  const right = other.split(" ");
  const length = Math.min(left.length, right.length);

  return left.slice(0, length).every((key, index) => key === right[index]);
}

export function withSequence(
  keymap: KeymapOverrides,
  profile: KeyboardProfile,
  id: string,
  slot: Slot,
  sequence: string,
): KeymapOverrides {
  const current = getSequences(profile, keymap, id);

  return withSequences(
    keymap,
    profile,
    id,
    slot === "new"
      ? [...current, sequence]
      : current.map((value, index) => (index === slot ? sequence : value)),
  );
}

export function replaceConflict(
  keymap: KeymapOverrides,
  profile: KeyboardProfile,
  { id, slot, sequence, commands }: Conflict,
): KeymapOverrides {
  let next = keymap;

  for (const other of commands) {
    next = withSequences(
      next,
      profile,
      other,
      getSequences(profile, next, other).filter((existing) => !clashes(sequence, existing)),
    );
  }

  return withSequence(next, profile, id, slot, sequence);
}

export function groupCommands(
  profile: KeyboardProfile,
  keymap: KeymapOverrides,
  filter: KeymapFilter,
  query = "",
): [string, string[]][] {
  const result = new Map<string, string[]>();
  const needle = query.trim().toLowerCase();

  for (const id of KEYMAP_COMMAND_IDS) {
    const meta = getCommandMeta(id);

    if (!meta || !isApplicable(profile, id)) continue;
    if (filter === "customized" && keymap[profile]?.[id] === undefined) continue;
    const sequences = getSequences(profile, keymap, id);

    if (filter === "unassigned" && sequences.length > 0) continue;
    if (
      filter === "conflicting" &&
      !sequences.some((sequence) => findConflicts(profile, keymap, id, sequence).length > 0)
    ) {
      continue;
    }
    if (
      needle &&
      ![meta.description, ...sequences.map((sequence) => formatSequence(sequence))].some((text) =>
        text.toLowerCase().includes(needle),
      )
    ) {
      continue;
    }

    result.set(meta.group, [...(result.get(meta.group) ?? []), id]);
  }

  return [...result];
}
