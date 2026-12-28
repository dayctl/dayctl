export const CLIENT_ID = "GOOGLE_OAUTH_CLIENT_ID";
export const CLIENT_SECRET = "GOOGLE_OAUTH_CLIENT_SECRET";
export const MICROSOFT_CLIENT_ID = "MICROSOFT_OAUTH_CLIENT_ID";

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
      signal: AbortSignal.timeout(15000),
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

export function resolveMicrosoftClientId(production, env = process.env) {
  if (production && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(production))
    throw new Error(`The GitHub variable ${MICROSOFT_CLIENT_ID} is malformed.`);
  if (env[MICROSOFT_CLIENT_ID] && env[MICROSOFT_CLIENT_ID] !== production)
    throw new Error(
      `${MICROSOFT_CLIENT_ID} in this shell differs from the GitHub variable; unset it.`,
    );
  return production;
}
