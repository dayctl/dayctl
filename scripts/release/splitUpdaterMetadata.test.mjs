import { describe, expect, it } from "vitest";
import { macOSArtifacts } from "./macosArtifacts.mjs";
import {
  createSplitUpdaterMetadata,
  assertSplitUpdaterPlatforms,
} from "./splitUpdaterMetadata.mjs";

const input = {
  repository: "dayctl/dayctl",
  tag: "v0.2.7",
  version: "0.2.7",
  notes: "Release notes",
  signatures: {
    arm64: "arm64-signature",
    x86_64: "intel-signature",
    universal: "bridge-signature",
  },
};

describe("split macOS distribution", () => {
  it("defines unique artifacts for both architectures", () => {
    const artifacts = macOSArtifacts("0.2.7");

    expect(artifacts.map((item) => item.dmg)).toEqual([
      "dayctl_0.2.7_aarch64.dmg",
      "dayctl_0.2.7_x64.dmg",
    ]);

    expect(new Set(artifacts.map((item) => item.archive)).size).toBe(2);
  });

  it.each(["", "../0.2.7", "v0.2.7", "0.2.7-beta"])(
    "rejects invalid stable version %s",
    (version) => {
      expect(() => macOSArtifacts(version)).toThrow();
    },
  );

  it("creates architecture-specific updater metadata", () => {
    const metadata = createSplitUpdaterMetadata(input);

    expect(metadata.platforms["darwin-aarch64"]).toEqual({
      url: "https://github.com/dayctl/dayctl/releases/download/v0.2.7/dayctl_0.2.7_aarch64.app.tar.gz",
      signature: "arm64-signature",
    });

    expect(metadata.platforms["darwin-x86_64"]).toEqual({
      url: "https://github.com/dayctl/dayctl/releases/download/v0.2.7/dayctl_0.2.7_x64.app.tar.gz",
      signature: "intel-signature",
    });

    expect(metadata.platforms["darwin-aarch64-app"]).toEqual(metadata.platforms["darwin-aarch64"]);

    expect(metadata.platforms["darwin-universal"]).toEqual({
      url: "https://github.com/dayctl/dayctl/releases/download/v0.2.7/dayctl_0.2.7_universal.app.tar.gz",
      signature: "bridge-signature",
    });

    expect(() => assertSplitUpdaterPlatforms({ ...input, metadata })).not.toThrow();
  });

  it("rejects mismatched tags", () => {
    expect(() => createSplitUpdaterMetadata({ ...input, tag: "v0.2.6" })).toThrow();
  });

  it("rejects missing signatures", () => {
    expect(() =>
      createSplitUpdaterMetadata({
        ...input,
        signatures: { arm64: "signature" },
      }),
    ).toThrow();
  });

  it("rejects duplicate signatures", () => {
    expect(() =>
      createSplitUpdaterMetadata({
        ...input,
        signatures: { arm64: "same", x86_64: "same", universal: "other" },
      }),
    ).toThrow();
  });

  it("rejects missing platforms", () => {
    const metadata = createSplitUpdaterMetadata(input);
    delete metadata.platforms["darwin-aarch64"];

    expect(() => assertSplitUpdaterPlatforms({ ...input, metadata })).toThrow();
  });

  it("keeps the key installed universal builds request", () => {
    const metadata = createSplitUpdaterMetadata(input);
    delete metadata.platforms["darwin-universal"];

    expect(() => assertSplitUpdaterPlatforms({ ...input, metadata })).toThrow(
      "Unexpected updater platforms",
    );
  });

  it("rejects swapped architecture archives", () => {
    const metadata = createSplitUpdaterMetadata(input);

    metadata.platforms["darwin-aarch64"].url = metadata.platforms["darwin-x86_64"].url;

    expect(() => assertSplitUpdaterPlatforms({ ...input, metadata })).toThrow(
      "Invalid updater URL",
    );
  });

  it("rejects mismatched signatures", () => {
    const metadata = createSplitUpdaterMetadata(input);

    metadata.platforms["darwin-aarch64"].signature = "invalid";

    expect(() => assertSplitUpdaterPlatforms({ ...input, metadata })).toThrow(
      "Invalid updater signature",
    );
  });

  it("rejects unexpected universal aliases", () => {
    const metadata = createSplitUpdaterMetadata(input);

    metadata.platforms["darwin-universal-app"] = metadata.platforms["darwin-universal"];

    expect(() => assertSplitUpdaterPlatforms({ ...input, metadata })).toThrow(
      "Unexpected updater platforms",
    );
  });

  it("rejects mismatched release versions", () => {
    const metadata = createSplitUpdaterMetadata(input);
    metadata.version = "0.2.6";

    expect(() => assertSplitUpdaterPlatforms({ ...input, metadata })).toThrow();
  });
});
