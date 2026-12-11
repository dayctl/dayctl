# Google Calendar configuration

Google account connection is optional. Local calendars work without Google credentials. Google OAuth credentials are native build configuration and never enter Vite environment variables, SQLite, preferences, or webview state.

## Configure Google Cloud

1. Create a Google Cloud project owned by Yellowey's maintainer.
2. Enable Google Calendar API.
3. Configure Google Auth Platform branding, audience, support contact, and privacy policy.
4. Choose External audience for public users. Add developer test accounts while the app remains in Testing.
5. Add only `openid`, `email`, `https://www.googleapis.com/auth/calendar.events`, and `https://www.googleapis.com/auth/calendar.calendarlist.readonly`.
6. Create an OAuth client with application type **Desktop app**.
7. Keep its client ID separate from user credentials. Desktop clients are public clients. The optional client secret can be distributed and is not a security boundary.

Google requires OAuth verification for public apps using sensitive scopes. Do not describe Yellowey as verified or approved until Google completes required reviews. API quota and account limits remain controlled by the Google Cloud project.

## Development build

Set native compile-time variables before launching Tauri:

```bash
YELLOWEY_GOOGLE_OAUTH_CLIENT_ID="<desktop-client-id>" pnpm tauri dev
```

`YELLOWEY_GOOGLE_OAUTH_CLIENT_SECRET` is optional and may be set for token endpoints that require desktop client metadata. Do not put either value in `.env`, `VITE_*`, frontend code, or source control. Rebuild the native app after changing configuration. Builds without a client ID show Google connection as unavailable.

## Production distribution

Set GitHub Actions variable `YELLOWEY_GOOGLE_OAUTH_CLIENT_ID` for production builds. If Google requires a client secret, store it as `YELLOWEY_GOOGLE_OAUTH_CLIENT_SECRET` secret; its secrecy does not protect a public desktop client. The release workflow must fail when the client ID is missing.

Public users use Yellowey's configured client and must not create their own Google Cloud projects. While the consent screen is in Testing, Google documents that test-user authorizations expire after seven days, including refresh tokens. Move to the appropriate production audience and complete verification before public release.

## Behavior

Authorization, synchronization, conflicts and disconnection are described in [calendar providers](calendar-providers.md). Each instance of a recurring Google event appears as its own event; editing a whole series is not available. Disconnecting does not revoke authorization held by other devices, and when offline the app reports that revocation was not confirmed. SQLite is not encrypted by Yellowey; Keychain protects only the refresh credential.

## References

- [OAuth 2.0 for Desktop Apps](https://developers.google.com/identity/protocols/oauth2/native-app)
- [Google Calendar API scopes](https://developers.google.com/workspace/calendar/api/auth)
- [Configure OAuth consent and choose scopes](https://developers.google.com/workspace/guides/configure-oauth-consent)
- [Google Calendar incremental synchronization](https://developers.google.com/workspace/calendar/api/guides/sync)
- [Google Calendar event insertion and client IDs](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert)
- [Google Calendar recurring event instances](https://developers.google.com/workspace/calendar/api/v3/reference/events/instances)
- [Manage OAuth app audience and test users](https://support.google.com/cloud/answer/15549945)
