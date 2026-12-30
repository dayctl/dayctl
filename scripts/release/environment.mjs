import { execFileSync } from "node:child_process";
import { homedir } from "node:os";

const read = (command, args) => {
  try {
    return execFileSync(command, args, { encoding: "utf8", stdio: "pipe" }).trim();
  } catch {
    return "";
  }
};
const variable = (name) => read("gh", ["variable", "get", name]);
const keychain = (name) =>
  read("security", [
    ...["find-generic-password", "-a", "dayctl", "-s", `dayctl release: ${name}`, "-w"],
  ]);

export function releaseEnvironment(env = process.env, sources = { variable, keychain }) {
  const oauth = {
    GOOGLE_OAUTH_CLIENT_ID:
      env.GOOGLE_OAUTH_CLIENT_ID || sources.variable("GOOGLE_OAUTH_CLIENT_ID"),
    GOOGLE_OAUTH_CLIENT_SECRET:
      env.GOOGLE_OAUTH_CLIENT_SECRET || sources.keychain("GOOGLE_OAUTH_CLIENT_SECRET"),
    MICROSOFT_OAUTH_CLIENT_ID:
      env.MICROSOFT_OAUTH_CLIENT_ID || sources.variable("MICROSOFT_OAUTH_CLIENT_ID"),
  };
  for (const name of ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"])
    if (!oauth[name]) throw new Error(`${name} is not available (docs/release.md#credentials).`);
  const clean = Object.fromEntries(
    Object.entries(env).filter(([name]) => !(name in oauth) && !name.startsWith("TAURI_SIGNING_")),
  );
  return { clean, oauth };
}

// Panic messages contain source paths, which would publish the name of the local user.
export const withoutLocalPaths = (env, home = homedir()) => ({
  ...env,
  CARGO_ENCODED_RUSTFLAGS: `--remap-path-prefix=${home}=/build`,
});
