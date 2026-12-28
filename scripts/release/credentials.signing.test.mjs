import { execFileSync } from "node:child_process";
import { chmod, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { tauri } from "./bridgeArtifact.mjs";
import { cleanEnvironment, signingEnvironment, validateSigning } from "./credentials.mjs";

const password = String.raw` a\n$HOME"'!%\é🔑	z `;
let directory;
let key;
let publicKey;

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

describe("updater signing credentials", () => {
  it("signs with a password that holds spaces, quotes, backslashes and emoji", async () => {
    await expect(
      validateSigning(await signingEnvironment(password, {}, key), publicKey),
    ).resolves.toBeUndefined();
  });

  it("accepts the key content that CI provides", async () => {
    const content = await readFile(key, "utf8");
    const env = await signingEnvironment(password, { TAURI_SIGNING_PRIVATE_KEY: content });
    expect(env).not.toHaveProperty("TAURI_SIGNING_PRIVATE_KEY_PATH");
    await expect(validateSigning(env, publicKey)).resolves.toBeUndefined();
  });

  it("rejects a trimmed or empty password without repeating it", async () => {
    for (const wrong of [password.trim(), ""]) {
      const failure = await validateSigning(
        await signingEnvironment(wrong, {}, key),
        publicKey,
      ).catch((error) => error);
      expect(failure.message).toContain("signing failed");
      expect(failure.message).not.toContain(password.trim());
    }
  });

  it("rejects a key that does not match the public key of the app", async () => {
    const { plugins } = JSON.parse(await readFile("src-tauri/tauri.macos.conf.json", "utf8"));
    await expect(
      validateSigning(await signingEnvironment(password, {}, key), plugins.updater.pubkey),
    ).rejects.toThrow("different key");
  });

  it("rejects a missing key and one that other users can read", async () => {
    await expect(signingEnvironment(password, {}, join(directory, "none"))).rejects.toThrow(
      "not found",
    );
    await chmod(key, 0o644);
    await expect(signingEnvironment(password, {}, key)).rejects.toThrow("chmod 600");
    await chmod(key, 0o600);
  });

  it("removes every credential from the environment of other steps", () => {
    const env = cleanEnvironment(
      {},
      {
        PATH: "/bin",
        TAURI_SIGNING_PRIVATE_KEY: "x",
        TAURI_SIGNING_PRIVATE_KEY_PATH: "x",
        TAURI_SIGNING_PRIVATE_KEY_PASSWORD: "x",
        GOOGLE_OAUTH_CLIENT_SECRET: "x",
        GH_TOKEN: "x",
      },
    );
    expect(env).toEqual({ PATH: "/bin", CI: "true" });
  });
});
