import type { CalendarProviderInfo } from "../../accounts/account.types";
import type { CalendarProvider } from "../calendar.types";

export type ServerPresetId = "caldav";

export type SetupServiceId = "google" | ServerPresetId | "local";

export interface SetupService {
  id: SetupServiceId;
  label: string;
  note?: string;
  account: boolean;
}

interface ServerPreset {
  title: string;
  summary: string;
  addressHint?: string;
  usernameLabel: string;
  passwordLabel: string;
}

export const SERVER_PRESETS: Readonly<Record<ServerPresetId, ServerPreset>> = {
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
  { id: "caldav", provider: "caldav", label: "Other calendar server" },
  { id: "local", label: "New local calendar" },
];

export function getSetupServices(providers: readonly CalendarProviderInfo[]): SetupService[] {
  return SERVICES.filter(({ provider }) =>
    provider
      ? providers.some((info) => info.provider === provider && info.availability.available)
      : true,
  ).map(({ id, label, note, provider }) => ({
    id,
    label,
    note,
    account: provider !== undefined,
  }));
}

export function isServerPreset(id: string): id is ServerPresetId {
  return id in SERVER_PRESETS;
}

export function getServerAddress(entered: string): string {
  const address = entered.trim();
  return /^[a-z][a-z\d+.-]*:\/\//i.test(address) ? address : `https://${address}`;
}
