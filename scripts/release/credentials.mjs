import { execFileSync } from "node:child_process";
import { readFile, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { signArchive } from "./bridgeArtifact.mjs";
import { verifyUpdaterSignature } from "./updaterSignature.mjs";
import { withTemporaryDirectory } from "./verifyMacOSApp.mjs";

const PASSWORD = "TAURI_SIGNING_PRIVATE_KEY_PASSWORD";
const CLIENT_ID = "GOOGLE_OAUTH_CLIENT_ID";
const CLIENT_SECRET = "GOOGLE_OAUTH_CLIENT_SECRET";
const SENSITIVE = [
  "TAURI_SIGNING_PRIVATE_KEY",
  "TAURI_SIGNING_PRIVATE_KEY_PATH",
  PASSWORD,
  CLIENT_ID,
  CLIENT_SECRET,
  "GH_TOKEN",
  "GITHUB_TOKEN",
  "HOMEBREW_TAP_TOKEN",
];
const updaterKey = join(homedir(), ".tauri/yellowey/updater.key");

export function cleanEnvironment(additions = {}, env = process.env) {
  const inherited = Object.entries(env).filter(([name]) => !SENSITIVE.includes(name));
  return { ...Object.fromEntries(inherited), CI: "true", ...additions };
}

export function keychain({ path, execute = execFileSync } = {}) {
  const target = path ? [path] : [];
  const service = (name) => `dayctl release: ${name}`;
  const read = (name) => {
    try {
      const encoded = execute(
        "security",
        ["find-generic-password", "-a", "dayctl", "-s", service(name), "-w", ...target],
        { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
      );
      return { value: Buffer.from(encoded, "base64").toString("utf8") };
    } catch (error) {
      return { value: null, denied: error.status !== 44 };
    }
  };
  return {
    read(name) {
      const { value, denied } = read(name);
      if (denied) console.error(`macOS did not allow access to ${name} in Keychain.`);
      return value;
    },
    store(name, value) {
      const encoded = Buffer.from(value, "utf8").toString("base64");
      const command = `add-generic-password -a dayctl -s "${service(name)}" -T "" -w "${encoded}"${path ? ` "${path}"` : ""}\n`;
      const stdio = ["pipe", "ignore", "ignore"];
      try {
        execute(
          "security",
          ["delete-generic-password", "-a", "dayctl", "-s", service(name), ...target],
          { stdio: "ignore" },
        );
      } catch (error) {
        if (error.status !== 44) return "not stored";
      }
      try {
        execute("security", ["-i"], { input: command, stdio });
      } catch {
        return "not stored";
      }
      const saved = read(name);
      if (saved.denied) return "not confirmed, because macOS did not allow reading it back";
      return saved.value === value ? "stored" : "not stored";
    },
  };
}

export async function resolveSecret({ name, label, validate, env, store, prompt }) {
  if (env[name]) {
    await validate(env[name]);
    return env[name];
  }
  const stored = store.read(name);
  if (stored) {
    try {
      await validate(stored);
      return stored;
    } catch (error) {
      console.error(`The ${label} stored in Keychain was rejected: ${error.message}`);
    }
  }
  if (!prompt) throw new Error(`Missing ${label}. Set ${name} or use an interactive terminal.`);
  for (let attempt = 1; ; attempt += 1) {
    const value = await prompt.ask(`${label} (hidden): `, { hidden: true });
    try {
      await validate(value);
    } catch (error) {
      if (attempt === 3) throw error;
      console.error(error.message);
      continue;
    }
    const question = `Store the ${label} in your login Keychain? macOS asks before each use. [y/N] `;
    if (await prompt.confirm(question))
      console.log(`Keychain entry for the ${label}: ${store.store(name, value)}.`);
    return value;
  }
}

export async function signingEnvironment(password, env = process.env, keyFile = updaterKey) {
  if (env.TAURI_SIGNING_PRIVATE_KEY)
    return cleanEnvironment(
      { TAURI_SIGNING_PRIVATE_KEY: env.TAURI_SIGNING_PRIVATE_KEY, [PASSWORD]: password },
      env,
    );
  const file = env.TAURI_SIGNING_PRIVATE_KEY_PATH || keyFile;
  const metadata = await stat(file).catch(() => null);
  if (!metadata?.isFile()) throw new Error(`Updater signing key not found: ${file}`);
  if (metadata.mode & 0o077)
    throw new Error(`Updater signing key is readable by other users; run chmod 600 ${file}`);
  return cleanEnvironment({ TAURI_SIGNING_PRIVATE_KEY_PATH: file, [PASSWORD]: password }, env);
}

export function validateSigning(environment, publicKey) {
  return withTemporaryDirectory(async (directory) => {
    const file = join(directory, "signing-check");
    await writeFile(file, "dayctl signing check");
    signArchive(file, "0.0.0", environment);
    verifyUpdaterSignature({
      archive: await readFile(file),
      signature: await readFile(`${file}.sig`, "utf8"),
      publicKey,
    });
  });
}

export async function validateGoogleClient({ id, secret }, request = fetch) {
  if (!secret.trim()) throw new Error("The Google OAuth client secret is empty.");
  let reason;
  try {
    const response = await request("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: "dayctl-release-check",
        client_id: id,
        client_secret: secret,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    reason = (await response.json()).error;
  } catch {
    reason = "no answer";
  }
  if (["invalid_client", "unauthorized_client"].includes(reason))
    throw new Error("Google rejected the OAuth client ID or secret.");
  if (reason !== "invalid_grant")
    console.warn("Google could not confirm the OAuth client; continuing without that check.");
}

export function resolveClientId(production, env = process.env) {
  const id = production;
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(id ?? ""))
    throw new Error(`The GitHub variable ${CLIENT_ID} is missing or malformed.`);
  if (env[CLIENT_ID] && env[CLIENT_ID] !== id)
    throw new Error(`${CLIENT_ID} in this shell differs from the GitHub variable; unset it.`);
  return id;
}

export async function releaseCredentials({
  publicKey,
  productionClientId,
  prompt,
  env = process.env,
  store = keychain(),
  request = fetch,
}) {
  const id = resolveClientId(productionClientId, env);
  const password = await resolveSecret({
    name: PASSWORD,
    label: "updater key password",
    validate: async (value) => validateSigning(await signingEnvironment(value, env), publicKey),
    env,
    store,
    prompt,
  });
  const secret = await resolveSecret({
    name: CLIENT_SECRET,
    label: "Google OAuth client secret",
    validate: (value) => validateGoogleClient({ id, secret: value }, request),
    env,
    store,
    prompt,
  });
  return { signing: await signingEnvironment(password, env), google: { id, secret } };
}
