import type {
  CalDavLogin,
  CalendarAccount,
  CalendarProviderInfo,
  CalendarSyncReport,
  DisconnectProgress,
  GoogleSetupStatus,
} from "./account.types";

export interface AccountRepository {
  list(): Promise<CalendarAccount[]>;
  setupStatus(): Promise<GoogleSetupStatus>;
  providerInfo(): Promise<CalendarProviderInfo[]>;
  connectGoogle(): Promise<CalendarAccount>;
  connectCalDav(login: CalDavLogin): Promise<CalendarAccount>;
  reconnect(id: string): Promise<CalendarAccount>;
  cancelGoogle(): Promise<void>;
  disconnect(id: string, operationId: string): Promise<boolean>;
  cancelDisconnect(operationId: string): Promise<boolean>;
  subscribeDisconnect(onProgress: (progress: DisconnectProgress) => void): Promise<() => void>;
  synchronize(id: string): Promise<CalendarSyncReport>;
  subscribe(onChange: () => void): Promise<() => void>;
}
