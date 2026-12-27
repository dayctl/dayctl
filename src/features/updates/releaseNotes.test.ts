import { getSafeReleaseNotes, parseReleaseNotes } from "./releaseNotes";
import { expect, it } from "vitest";

it("keeps bounded remote notes as plain text and normalizes line endings", () => {
  expect(getSafeReleaseNotes("<script>hello</script>\r\n- Added: item")).toBe(
    "<script>hello</script>\n- Added: item",
  );
  expect(getSafeReleaseNotes("\u0000")).toBeNull();
});

it("ignores missing and oversized release notes", () => {
  expect(getSafeReleaseNotes(null)).toBeNull();
  expect(getSafeReleaseNotes("x".repeat(6001))).toBeNull();
});

it("groups notes in the release format and falls back to plain text", () => {
  expect(parseReleaseNotes("- **Added:** A view.\r\n- **Fixed:** A bug.\n")).toEqual([
    { type: "Added", description: "A view." },
    { type: "Fixed", description: "A bug." },
  ]);
  expect(parseReleaseNotes("- **Added:** A view.\nSee the website.")).toBe(
    "- **Added:** A view.\nSee the website.",
  );
  expect(parseReleaseNotes(null)).toBeNull();
});
