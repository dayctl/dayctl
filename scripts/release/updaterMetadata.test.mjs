import { describe, expect, it } from "vitest";
import { assertReleaseMetadata } from "./updaterMetadata.mjs";
import { assertMacOSUpdaterPlatforms } from "./updaterMetadata.mjs";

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

describe("macOS updater platforms", () => {
  const repository = "yllwey/yellowey";
  const tag = "v0.1.8";
  const archiveName = "yellowey_0.1.8_universal.app.tar.gz";
  const archiveAssetId = 854999700;
  const signature = "test-updater-signature";

  const apiUrl = `https://api.github.com/repos/${repository}/releases/assets/${archiveAssetId}`;

  const browserUrl = `https://github.com/${repository}/releases/download/${tag}/${archiveName}`;

  function createInput(url = apiUrl) {
    return {
      repository,
      tag,
      archiveName,
      archiveAssetId,
      signature,
      metadata: {
        platforms: Object.fromEntries(
          [
            "darwin-aarch64",
            "darwin-x86_64",
            "darwin-universal",
            "darwin-aarch64-app",
            "darwin-x86_64-app",
            "darwin-universal-app",
          ].map((platform) => [platform, { url, signature }]),
        ),
      },
    };
  }

  it("accepts Tauri Action v1 asset API URLs", () => {
    expect(() => assertMacOSUpdaterPlatforms(createInput())).not.toThrow();
  });

  it("accepts version-specific browser download URLs", () => {
    expect(() => assertMacOSUpdaterPlatforms(createInput(browserUrl))).not.toThrow();
  });

  it("rejects an incorrect archive asset ID", () => {
    const input = createInput();
    input.archiveAssetId = 123456;

    expect(() => assertMacOSUpdaterPlatforms(input)).toThrow("Invalid updater URL");
  });

  it("rejects URLs belonging to another repository", () => {
    const input = createInput("https://api.github.com/repos/other/repo/releases/assets/854999700");

    expect(() => assertMacOSUpdaterPlatforms(input)).toThrow("Invalid updater URL");
  });

  it("rejects an outdated release download URL", () => {
    const input = createInput(browserUrl.replace("v0.1.8", "v0.1.7"));

    expect(() => assertMacOSUpdaterPlatforms(input)).toThrow("Invalid updater URL");
  });

  it("requires the Apple Silicon platform", () => {
    const input = createInput();
    delete input.metadata.platforms["darwin-aarch64"];

    expect(() => assertMacOSUpdaterPlatforms(input)).toThrow(
      "Missing updater platform: darwin-aarch64",
    );
  });

  it("requires the Intel platform", () => {
    const input = createInput();
    delete input.metadata.platforms["darwin-x86_64"];

    expect(() => assertMacOSUpdaterPlatforms(input)).toThrow(
      "Missing updater platform: darwin-x86_64",
    );
  });

  it("accepts metadata without optional platform aliases", () => {
    const input = createInput();

    input.metadata.platforms = {
      "darwin-aarch64": { url: apiUrl, signature },
      "darwin-x86_64": { url: apiUrl, signature },
    };

    expect(() => assertMacOSUpdaterPlatforms(input)).not.toThrow();
  });

  it("rejects a mismatched signature", () => {
    const input = createInput();

    input.metadata.platforms["darwin-aarch64"].signature = "incorrect-signature";

    expect(() => assertMacOSUpdaterPlatforms(input)).toThrow("Invalid updater signature");
  });

  it("validates optional platform aliases", () => {
    const input = createInput();

    input.metadata.platforms["darwin-universal-app"].url = "https://example.com/archive.tar.gz";

    expect(() => assertMacOSUpdaterPlatforms(input)).toThrow("Invalid updater URL");
  });

  it("rejects an empty archive signature", () => {
    const input = createInput();
    input.signature = "";

    expect(() => assertMacOSUpdaterPlatforms(input)).toThrow(
      "Updater archive signature is missing",
    );
  });

  it("rejects invalid archive asset IDs", () => {
    const input = createInput();
    input.archiveAssetId = -1;

    expect(() => assertMacOSUpdaterPlatforms(input)).toThrow("Invalid updater archive asset ID");
  });
});
