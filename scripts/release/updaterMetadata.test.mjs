import { expect, it } from "vitest";
import { assertReleaseMetadata } from "./updaterMetadata.mjs";

const expected = {
  release: { draft: true, tag_name: "v0.1.5", body: "- **Added:** A feature." },
  metadata: { version: "0.1.5", notes: "- **Added:** A feature." },
  tag: "v0.1.5",
  version: "0.1.5",
  notes: "- **Added:** A feature.",
};

it("accepts matching draft release and updater notes", () => {
  expect(() => assertReleaseMetadata(expected)).not.toThrow();
});

it.each([
  [{ ...expected, metadata: { ...expected.metadata, version: "0.1.4" } }],
  [{ ...expected, metadata: { ...expected.metadata, notes: "other" } }],
  [{ ...expected, release: { ...expected.release, body: "other" } }],
  [{ ...expected, release: { ...expected.release, draft: false } }],
])("rejects mismatched updater metadata", (input) => {
  expect(() => assertReleaseMetadata(input)).toThrow();
});
