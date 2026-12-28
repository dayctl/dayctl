import { execFileSync } from "node:child_process";
import { chmod, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { tauri } from "./bridgeArtifact.mjs";
import { releaseCredentials } from "./credentials.mjs";
import { resolveMicrosoftClientId } from "./oauthClients.mjs";
import { resolveClientId } from "./oauthClients.mjs";
import { validateGoogleClient } from "./oauthClients.mjs";

const password = String.raw` a\n$HOME"'!%\é🔑	z `;
const id = "123-abc.apps.googleusercontent.com";
const emptyStore = () => ({ read: () => null, store: vi.fn() });
let directory;
let key;
let publicKey;

const google = (error) => async () => ({ json: async () => ({ error }) });

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "dayctl-credentials-test-"));
  key = join(directory, "updater.key");
  execFileSync(process.execPath, [tauri, "signer", "generate", "--ci", "-w", key, "-p", password], {
    stdio: "ignore",
  });
  await chmod(key, 0o600);
  publicKey = await readFile(`${key}.pub`, "utf8");
}, 30_000);
afterAll(() => rm(directory, { recursive: true, force: true }));
afterEach(() => vi.restoreAllMocks());

describe("Google OAuth client", () => {
  it("rejects a client that Google refuses", async () => {
    await expect(
      validateGoogleClient({ id, secret: "x" }, google("invalid_client")),
    ).rejects.toThrow("rejected");
    await expect(validateGoogleClient({ id, secret: " " }, google())).rejects.toThrow("empty");
  });

  it("accepts a known client and says when Google could not confirm it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await validateGoogleClient({ id, secret: "x" }, google("invalid_grant"));
    expect(warn).not.toHaveBeenCalled();
    await validateGoogleClient({ id, secret: "x" }, async () => {
      throw new Error("offline");
    });
    expect(warn).toHaveBeenCalledOnce();
  });

  it("uses the production client ID and refuses a different one in the shell", () => {
    expect(resolveClientId(id, {})).toBe(id);
    expect(resolveClientId(id, { GOOGLE_OAUTH_CLIENT_ID: id })).toBe(id);
    expect(() => resolveClientId(id, { GOOGLE_OAUTH_CLIENT_ID: `test-${id}` })).toThrow("differs");
    for (const missing of [null, "", "malformed"])
      expect(() => resolveClientId(missing, { GOOGLE_OAUTH_CLIENT_ID: id })).toThrow("missing");
  });

  it("accepts a missing Microsoft client ID but not a malformed or different one", () => {
    const client = "12345678-1234-1234-1234-123456789abc";
    expect(resolveMicrosoftClientId("", {})).toBe("");
    expect(resolveMicrosoftClientId(client, { MICROSOFT_OAUTH_CLIENT_ID: client })).toBe(client);
    expect(() => resolveMicrosoftClientId("nope", {})).toThrow("malformed");
    for (const production of ["", client])
      expect(() =>
        resolveMicrosoftClientId(production, { MICROSOFT_OAUTH_CLIENT_ID: "other" }),
      ).toThrow("differs");
  });

  it("checks both credentials before returning them", async () => {
    const env = {
      TAURI_SIGNING_PRIVATE_KEY_PATH: key,
      TAURI_SIGNING_PRIVATE_KEY_PASSWORD: password,
      GOOGLE_OAUTH_CLIENT_SECRET: "secret",
    };
    const input = {
      publicKey,
      productionClientId: id,
      microsoftClientId: "",
      env,
      store: emptyStore(),
    };
    const result = await releaseCredentials({ ...input, request: google("invalid_grant") });
    expect(result.google).toEqual({ id, secret: "secret" });
    expect(result.signing).not.toHaveProperty("GOOGLE_OAUTH_CLIENT_SECRET");
    await expect(
      releaseCredentials({ ...input, request: google("invalid_client") }),
    ).rejects.toThrow("rejected");
  });
});
