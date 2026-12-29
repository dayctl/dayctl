const SIGNING = ["TAURI_SIGNING_PRIVATE_KEY", "TAURI_SIGNING_PRIVATE_KEY_PASSWORD"];
const GOOGLE = ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"];
const MICROSOFT = "MICROSOFT_OAUTH_CLIENT_ID";

export function releaseSecrets(env = process.env) {
  const required = (names) =>
    Object.fromEntries(
      names.map((name) => {
        if (!env[name]) throw new Error(`${name} is not set (docs/release.md).`);
        return [name, env[name]];
      }),
    );
  const signing = required(SIGNING);
  const oauth = { ...required(GOOGLE), [MICROSOFT]: env[MICROSOFT] ?? "" };
  const clean = Object.fromEntries(
    Object.entries(env).filter(([name]) => !(name in signing || name in oauth)),
  );
  return { clean, signing, oauth };
}
