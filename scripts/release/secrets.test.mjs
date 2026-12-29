import { describe, expect, it } from "vitest";
import { releaseSecrets } from "./secrets.mjs";

const env = {
  PATH: "/usr/bin",
  TAURI_SIGNING_PRIVATE_KEY: "key",
  TAURI_SIGNING_PRIVATE_KEY_PASSWORD: "password",
  GOOGLE_OAUTH_CLIENT_ID: "id",
  GOOGLE_OAUTH_CLIENT_SECRET: "secret",
  MICROSOFT_OAUTH_CLIENT_ID: "microsoft",
};

describe("release secrets", () => {
  it("keeps them out of the environment of the other build steps", () => {
    const { clean, signing, oauth } = releaseSecrets(env);
    expect(Object.keys(clean)).toEqual(["PATH"]);
    expect({ ...signing, ...oauth }).toEqual({ ...env, PATH: undefined });
  });

  it.each(Object.keys(env).filter((name) => name !== "PATH" && !name.startsWith("MICROSOFT")))(
    "refuses to build without %s",
    (name) => {
      expect(() => releaseSecrets({ ...env, [name]: "" })).toThrow(name);
    },
  );

  it("builds without the optional Microsoft client", () => {
    const { oauth } = releaseSecrets({ ...env, MICROSOFT_OAUTH_CLIENT_ID: undefined });
    expect(oauth.MICROSOFT_OAUTH_CLIENT_ID).toBe("");
  });
});
