import { execFileSync } from "node:child_process";
import { chmod, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ask } from "../ci/prompt.mjs";
import { tauri } from "./bridgeArtifact.mjs";
import {
  cleanEnvironment,
  keychain,
  releaseCredentials,
  resolveClientId,
  resolveSecret,
  signingEnvironment,
  validateGoogleClient,
  validateSigning,
} from "./credentials.mjs";

const password = String.raw` a\n$HOME"'!%\é🔑	z `;
const id = "123-abc.apps.googleusercontent.com";
const accept = async () => {};
const emptyStore = () => ({ read: () => null, store: vi.fn() });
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

const google = (error) => async () => ({ json: async () => ({ error }) });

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

describe("secret lookup", () => {
  const input = { name: "SECRET", label: "secret", validate: accept, env: {} };

  it("prefers the environment and fails on a wrong value there", async () => {
    const store = { read: vi.fn() };
    const env = { SECRET: "value" };
    await expect(resolveSecret({ ...input, env, store })).resolves.toBe("value");
    const validate = async () => {
      throw new Error("wrong");
    };
    await expect(resolveSecret({ ...input, env, store, validate })).rejects.toThrow("wrong");
    expect(store.read).not.toHaveBeenCalled();
  });

  it("fails without a terminal when nothing is stored", async () => {
    await expect(resolveSecret({ ...input, store: emptyStore(), prompt: null })).rejects.toThrow(
      "Missing secret",
    );
  });

  it.each([
    [true, 1],
    [false, 0],
  ])("stores an entered value only after consent (%s)", async (consent, stored) => {
    const store = emptyStore();
    const prompt = { ask: async () => password, confirm: vi.fn(async () => consent) };
    await expect(resolveSecret({ ...input, store, prompt })).resolves.toBe(password);
    expect(prompt.confirm).toHaveBeenCalledOnce();
    expect(store.store).toHaveBeenCalledTimes(stored);
  });

  it("asks again after a rejected stored or typed value, three times at most", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const validate = async (value) => {
      if (value !== "right") throw new Error("wrong");
    };
    const answers = ["bad", "right"];
    const prompt = { ask: async () => answers.shift() ?? "bad", confirm: async () => false };
    const store = { read: () => "stale", store: vi.fn() };
    await expect(resolveSecret({ ...input, validate, store, prompt })).resolves.toBe("right");
    await expect(resolveSecret({ ...input, validate, store, prompt })).rejects.toThrow("wrong");
  });

  it("reads a hidden answer exactly and shows none of it", async () => {
    const written = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const terminal = Object.assign(new PassThrough(), { isTTY: true, setRawMode: () => {} });
    const answer = ask("Password: ", { hidden: true, input: terminal });
    terminal.write(`${password}\r`);
    await expect(answer).resolves.toBe(password);
    expect(written.mock.calls.flat().join("")).toBe("Password: \n");
  });

  it("continues with a valid value when Keychain does not keep it", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const store = { read: () => null, store: () => "not stored" };
    const prompt = { ask: async () => password, confirm: async () => true };
    await expect(resolveSecret({ ...input, store, prompt })).resolves.toBe(password);
    expect(log).toHaveBeenCalledWith("Keychain entry for the secret: not stored.");
  });
});

describe("Keychain", () => {
  const encode = (value) => `${Buffer.from(value).toString("base64")}\n`;
  const exit = (status) => () => {
    throw Object.assign(new Error(`failed ${encode(password)}`), { status });
  };
  const store = (read) =>
    keychain({ execute: (command, args) => (args[0] === "find-generic-password" ? read() : "") });

  it("confirms a write only when the same value can be read back", () => {
    expect(store(() => encode(password)).store("SECRET", password)).toBe("stored");
    expect(store(() => encode("earlier")).store("SECRET", password)).toBe("not stored");
    expect(store(exit(44)).store("SECRET", password)).toBe("not stored");
    expect(store(exit(128)).store("SECRET", password)).toContain("not confirmed");
    expect(keychain({ execute: exit(1) }).store("SECRET", password)).toBe("not stored");
  });

  it("reports denied access without a value, and a missing entry silently", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(store(exit(44)).read("SECRET")).toBeNull();
    expect(error).not.toHaveBeenCalled();
    for (const status of [36, 51, 128]) expect(store(exit(status)).read("SECRET")).toBeNull();
    const text = error.mock.calls.flat().join("\n");
    expect(text).toContain("did not allow access to SECRET");
    expect(text).not.toContain(encode(password).trim());
  });

  it("passes the value on standard input, never as an argument", () => {
    const execute = vi.fn(() => encode(password));
    keychain({ execute }).store("SECRET", password);
    const text = JSON.stringify(execute.mock.calls.map(([command, args]) => [command, args]));
    expect(text).not.toContain(encode(password).trim());
    expect(execute.mock.calls[1][2].input).toContain(encode(password).trim());
  });

  it.runIf(process.platform === "darwin")("works with a real keychain", async () => {
    const path = join(directory, "test.keychain");
    const security = (...args) => execFileSync("security", args, { encoding: "utf8" });
    const open = (command, args, options) =>
      execFileSync(command, args, {
        ...options,
        ...(options.input && { input: options.input.replace('-T ""', "-A") }),
      });
    security("create-keychain", "-p", "test", path);
    try {
      expect(keychain({ path }).read("SECRET")).toBeNull();
      const guarded = (command, args, options) =>
        args[0] === "find-generic-password"
          ? encode(password)
          : execFileSync(command, args, options);
      for (let time = 1; time <= 2; time += 1)
        expect(keychain({ path, execute: guarded }).store("SECRET", password)).toBe("stored");
      expect(security("dump-keychain", "-a", path)).toMatch(/decrypt[\s\S]*?applications \(0\)/);
      const accessible = keychain({ path, execute: open });
      expect(accessible.store("OPEN", "earlier")).toBe("stored");
      expect(accessible.store("OPEN", password)).toBe("stored");
      expect(accessible.read("OPEN")).toBe(password);
    } finally {
      security("delete-keychain", path);
    }
    expect(keychain({ path, execute: open }).store("OPEN", password)).toBe("not stored");
  });
});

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

  it("checks both credentials before returning them", async () => {
    const env = {
      TAURI_SIGNING_PRIVATE_KEY_PATH: key,
      TAURI_SIGNING_PRIVATE_KEY_PASSWORD: password,
      GOOGLE_OAUTH_CLIENT_SECRET: "secret",
    };
    const input = { publicKey, productionClientId: id, env, store: emptyStore() };
    const result = await releaseCredentials({ ...input, request: google("invalid_grant") });
    expect(result.google).toEqual({ id, secret: "secret" });
    expect(result.signing).not.toHaveProperty("GOOGLE_OAUTH_CLIENT_SECRET");
    await expect(
      releaseCredentials({ ...input, request: google("invalid_client") }),
    ).rejects.toThrow("rejected");
  });
});
