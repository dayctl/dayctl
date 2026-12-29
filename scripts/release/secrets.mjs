import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const keyFile = join(homedir(), ".tauri/yellowey/updater.key");

function keychain(name) {
  try {
    const args = ["find-generic-password", "-a", "dayctl", "-s", `dayctl release: ${name}`, "-w"];
    return execFileSync("security", args, { encoding: "utf8" }).replace(/\n$/, "");
  } catch {
    throw new Error(`Set ${name} or store it in Keychain (docs/release.md).`);
  }
}

function variable(name) {
  try {
    const args = ["variable", "get", name];
    return execFileSync("gh", args, { encoding: "utf8", stdio: "pipe" }).trim();
  } catch {
    return "";
  }
}

export function releaseSecrets(env = process.env) {
  const id = env.GOOGLE_OAUTH_CLIENT_ID || variable("GOOGLE_OAUTH_CLIENT_ID");
  if (!id) throw new Error("GOOGLE_OAUTH_CLIENT_ID is not available.");
  const signing = {
    TAURI_SIGNING_PRIVATE_KEY: env.TAURI_SIGNING_PRIVATE_KEY || readFileSync(keyFile, "utf8"),
    TAURI_SIGNING_PRIVATE_KEY_PASSWORD:
      env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD || keychain("TAURI_SIGNING_PRIVATE_KEY_PASSWORD"),
  };
  const oauth = {
    GOOGLE_OAUTH_CLIENT_ID: id,
    GOOGLE_OAUTH_CLIENT_SECRET:
      env.GOOGLE_OAUTH_CLIENT_SECRET || keychain("GOOGLE_OAUTH_CLIENT_SECRET"),
    MICROSOFT_OAUTH_CLIENT_ID:
      env.MICROSOFT_OAUTH_CLIENT_ID || variable("MICROSOFT_OAUTH_CLIENT_ID"),
  };
  const clean = Object.fromEntries(
    Object.entries(env).filter(([name]) => !(name in signing || name in oauth)),
  );
  clean.PATH = `${join(homedir(), ".cargo/bin")}:${clean.PATH}`;
  return { clean, signing, oauth };
}
