import type { CalendarProviderInfo } from "../../accounts/account.types";
import type { CalendarProvider } from "../calendar.types";

export type ServerPresetId = "icloud" | "nextcloud" | "fastmail" | "radicale" | "caldav";

export type SetupServiceId =
  "google" | "outlook" | ServerPresetId | "subscription" | "local" | "import";

export interface SetupService {
  id: SetupServiceId;
  label: string;
  note?: string;
  account: boolean;
}

interface ServerPreset {
  title: string;
  summary: string;
  help?: string;
  address?: string;
  addressHint?: string;
  usernameLabel: string;
  passwordLabel: string;
}

export const SERVER_PRESETS: Readonly<Record<ServerPresetId, ServerPreset>> = {
  icloud: {
    title: "Connect iCloud",
    summary: "Use an app-specific password, not your Apple Account password.",
    help: "Open account.apple.com, choose Sign-In and Security, then App-Specific Passwords. Create one and paste it here.",
    address: "https://caldav.icloud.com/",
    usernameLabel: "Apple Account email",
    passwordLabel: "App-specific password",
  },
  nextcloud: {
    title: "Connect Nextcloud",
    summary: "Enter the address you open in your browser.",
    help: "In Nextcloud, open Settings, Security, then Devices & sessions. Create an app password and paste it here.",
    addressHint: "https://cloud.example.com",
    usernameLabel: "User name",
    passwordLabel: "App password",
  },
  fastmail: {
    title: "Connect Fastmail",
    summary: "Use an app password, not your Fastmail password.",
    help: "In Fastmail, open Settings, Privacy & Security, then Manage app passwords. Create one with access to calendars and paste it here.",
    address: "https://caldav.fastmail.com/",
    usernameLabel: "Fastmail email",
    passwordLabel: "App password",
  },
  radicale: {
    title: "Connect Radicale",
    summary: "Enter the address of your server. It must use https.",
    addressHint: "https://radicale.example.com",
    usernameLabel: "User name",
    passwordLabel: "Password",
  },
  caldav: {
    title: "Connect a calendar server",
    summary: "Works with servers that support CalDAV.",
    addressHint: "https://calendar.example.com",
    usernameLabel: "User name",
    passwordLabel: "Password",
  },
};

const SERVICES: readonly (Omit<SetupService, "account"> & { provider?: CalendarProvider })[] = [
  { id: "google", provider: "google", label: "Google Calendar" },
  { id: "outlook", provider: "outlook", label: "Microsoft Outlook", note: "Read-only" },
  { id: "icloud", provider: "caldav", label: "iCloud" },
  { id: "nextcloud", provider: "caldav", label: "Nextcloud" },
  { id: "fastmail", provider: "caldav", label: "Fastmail" },
  { id: "radicale", provider: "caldav", label: "Radicale" },
  { id: "caldav", provider: "caldav", label: "Other calendar server" },
  { id: "subscription", provider: "ics", label: "Subscribe to a calendar", note: "Read-only" },
  { id: "local", label: "New local calendar" },
  { id: "import", label: "Import a calendar file" },
];

export function getSetupServices(
  providers: readonly CalendarProviderInfo[],
  importAvailable: boolean,
): SetupService[] {
  return SERVICES.filter(({ id, provider }) =>
    provider
      ? providers.some((info) => info.provider === provider && info.availability.available)
      : id !== "import" || importAvailable,
  ).map(({ id, label, note, provider }) => ({
    id,
    label,
    note,
    account: provider !== undefined && provider !== "ics",
  }));
}

export function isServerPreset(id: string): id is ServerPresetId {
  return id in SERVER_PRESETS;
}

export function getPresetForServer(url: string): ServerPresetId {
  const address = url.toLowerCase();

  if (address.includes("caldav.icloud.com")) return "icloud";
  if (address.includes("caldav.fastmail.com")) return "fastmail";
  if (address.includes("/remote.php/")) return "nextcloud";
  return address.includes("radicale") ? "radicale" : "caldav";
}

export function getServerAddress(preset: ServerPresetId, entered: string): string {
  const address = SERVER_PRESETS[preset].address ?? entered.trim();
  const full = /^[a-z][a-z\d+.-]*:\/\//i.test(address) ? address : `https://${address}`;

  return preset === "nextcloud" && !full.includes("/remote.php")
    ? `${full.replace(/\/+$/, "")}/remote.php/dav/`
    : full;
}

export function getAccountService(
  provider: CalendarProvider,
  serverUrl?: string | null,
): SetupServiceId {
  if (provider === "caldav") return getPresetForServer(serverUrl ?? "");
  return provider === "ics" ? "subscription" : provider;
}
