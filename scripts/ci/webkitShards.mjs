import { readdir } from "node:fs/promises";
import path from "node:path";

const TEST_DIR = "tests/browser";

export const WEBKIT_SHARDS = [
  [
    "sidebar-performance.pw.ts",
    "themes.pw.ts",
    "recurring-mutations.pw.ts",
    "recurring-editor.pw.ts",
    "keyboard-navigation.pw.ts",
    "calendar-rapid-navigation.pw.ts",
    "typography.pw.ts",
    "event-preview.pw.ts",
    "calendar-month-geometry.pw.ts",
    "settings-search.pw.ts",
    "calendar-navigation-profile.pw.ts",
    "month-overflow.pw.ts",
  ],
  [
    "context-menu.pw.ts",
    "calendar-overlap.pw.ts",
    "event-editor-submit.pw.ts",
    "shortcut-manager.pw.ts",
    "sidebar-sections.pw.ts",
    "calendar-pager-settle.pw.ts",
    "drag-and-scope.pw.ts",
    "focus.pw.ts",
    "sidebar-resize.pw.ts",
    "calendar-smoke.pw.ts",
    "calendar-adjacent-month.pw.ts",
    "recurring-occurrences.pw.ts",
    "short-events.pw.ts",
  ],
];

export function shardFiles(shard) {
  const [index, total] = shard.split("/").map(Number);
  if (total !== WEBKIT_SHARDS.length) {
    throw new Error(
      `WEBKIT_SHARDS has ${WEBKIT_SHARDS.length} shards; PLAYWRIGHT_SHARD asked for ${total}.`,
    );
  }
  const files = WEBKIT_SHARDS[index - 1];
  if (!files) throw new Error(`No shard ${index} in WEBKIT_SHARDS.`);
  return files.map((file) => path.join(TEST_DIR, file));
}

export async function assertShardsCoverAllFiles(root) {
  const actual = (await readdir(path.join(root, TEST_DIR)))
    .filter((file) => file.endsWith(".pw.ts"))
    .sort();
  const listed = WEBKIT_SHARDS.flat().sort();
  const missing = actual.filter((file) => !listed.includes(file));
  const unknown = listed.filter((file) => !actual.includes(file));
  const duplicates = listed.filter((file, index) => listed.indexOf(file) !== index);
  if (missing.length || unknown.length || duplicates.length) {
    throw new Error(
      `WEBKIT_SHARDS is out of sync with ${TEST_DIR}: missing=${missing}, unknown=${unknown}, duplicates=${duplicates}.`,
    );
  }
}
