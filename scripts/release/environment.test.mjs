import { describe, expect, it } from "vitest";
import { releaseEnvironment, withoutLocalPaths } from "./environment.mjs";

const none = { variable: () => "", keychain: () => "" };
const oauth = {
  GOOGLE_OAUTH_CLIENT_ID: "id",
  GOOGLE_OAUTH_CLIENT_SECRET: "secret",
  MICROSOFT_OAUTH_CLIENT_ID: "microsoft",
};

describe("release environment", () => {
  it("keeps credentials out of the environment of the checks", () => {
    const env = { PATH: "/usr/bin", TAURI_SIGNING_PRIVATE_KEY: "key", ...oauth };
    expect(releaseEnvironment(env, none)).toEqual({ clean: { PATH: "/usr/bin" }, oauth });
  });

  it("reads identifiers from GitHub and the secret from Keychain", () => {
    const sources = {
      variable: (name) => `github ${name}`,
      keychain: (name) => `keychain ${name}`,
    };
    expect(releaseEnvironment({}, sources).oauth).toEqual({
      GOOGLE_OAUTH_CLIENT_ID: "github GOOGLE_OAUTH_CLIENT_ID",
      GOOGLE_OAUTH_CLIENT_SECRET: "keychain GOOGLE_OAUTH_CLIENT_SECRET",
      MICROSOFT_OAUTH_CLIENT_ID: "github MICROSOFT_OAUTH_CLIENT_ID",
    });
  });

  it.each(["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"])(
    "refuses to build without %s",
    (name) => {
      expect(() => releaseEnvironment({ ...oauth, [name]: "" }, none)).toThrow(name);
    },
  );

  it("builds without the optional Microsoft client", () => {
    const env = { ...oauth, MICROSOFT_OAUTH_CLIENT_ID: "" };
    expect(releaseEnvironment(env, none).oauth.MICROSOFT_OAUTH_CLIENT_ID).toBe("");
  });

  it("removes the home directory from compiled paths", () => {
    expect(withoutLocalPaths({ A: "1" }, "/Users/someone")).toEqual({
      A: "1",
      CARGO_ENCODED_RUSTFLAGS: "--remap-path-prefix=/Users/someone=/build",
    });
  });
});
