# Outlook configuration

Outlook.com and Microsoft 365 calendars are read through Microsoft Graph v1.0. The connection is optional and is offered only in builds that have a Microsoft client ID. Outlook calendars are read-only.

## Register the application

1. Open the [Microsoft Entra admin center](https://entra.microsoft.com) with an account that may register applications, then **App registrations**, **New registration**.
2. Name it `dayctl`. For supported account types choose **Accounts in any organizational directory and personal Microsoft accounts**.
3. Under **Authentication**, add the platform **Mobile and desktop applications** with the redirect URI `http://localhost/oauth2/callback`. Microsoft ignores the port of a localhost address, so no port is entered. The path has to match.
4. Under **API permissions**, add the delegated Microsoft Graph permissions `User.Read`, `Calendars.Read` and `offline_access`. Add no others. dayctl does not use mailbox permissions.
5. Do not create a client secret or certificate. dayctl is a public client and uses PKCE.
6. Copy the **Application (client) ID**.

Some organizations allow only applications from a [verified publisher](https://learn.microsoft.com/entra/identity-platform/publisher-verification-overview) or need an administrator to approve them.

## Build configuration

The client ID is read when the application is compiled:

```bash
MICROSOFT_OAUTH_CLIENT_ID="<application-client-id>" pnpm tauri dev
```

It is not a secret, but keep it out of `VITE_*` variables and source control. Changing it requires every Outlook account to reconnect. Releases read it from the GitHub Actions variable `MICROSOFT_OAUTH_CLIENT_ID` ([release](release.md#credentials)). Without it, published builds do not offer Outlook.

## Synchronization

Sign-in uses the system browser and a listener on `127.0.0.1`, as for [Google](calendar-providers.md#google-sign-in-and-credentials). The refresh token is kept in the macOS Keychain.

Every calendar of the account is read with a `calendarView` delta query, from 366 days before to 366 days after today. The window moves once a month with a complete read. An incomplete listing removes nothing. Microsoft time zone names are mapped to IANA zones.

Microsoft's API reference documents the delta query for the default calendar only, while its guide describes it for any calendar. This needs a check with a real account that has more than one calendar.

## Why it is read-only

dayctl changes a synchronized event only when the server refuses the change if somebody else edited the event first. Microsoft does not document `If-Match` for updating or deleting events. The write path exists and is tested against synthetic responses, which prove nothing about the service, so it is disabled by `WRITES_VERIFIED` in `providers/outlook/provider.rs`. The application requests no write permission.

To verify it, use a disposable account and a build with another application identifier:

1. Read an event and note its `@odata.etag` and `changeKey`.
2. Change the event in Outlook on the web.
3. Send `PATCH /me/events/{id}` with `If-Match` set to the old value. It must answer 412 and leave the event as it is.
4. Repeat with `DELETE`, and repeat both for an occurrence, a series master and an event in a second calendar.
5. Repeat with a personal and an organizational account.

Changes may be enabled only if every case answers 412. That also needs the `Calendars.ReadWrite` permission.

## Limitations

- No changes, answers to invitations or sharing changes. Who has access can be shown to the owner.
- Shared calendars appear when Outlook lists them for the account.
- Nothing here has been verified against Microsoft Graph.
