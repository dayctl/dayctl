import type { CalendarProvider } from "../calendars/calendar.types";

export interface CalendarAccount {
  id: string;
  provider: CalendarProvider;
  email: string;
  displayName: string | null;
  serverUrl?: string | null;
  status: "connected" | "offline" | "attention" | "revoked";
  lastSyncedAt: string | null;
  syncError: string | null;

  syncErrorCode?: string | null;
  calendarCount?: number;
  failedCalendarCount?: number;
  failedChangeCount?: number;
  partialChangeCount?: number;
  uncertainChangeCount?: number;
  pendingRenameCount?: number;
  managesCalendars?: boolean;
  pendingCount: number;
  conflictCount: number;
}

export interface GoogleSetupStatus {
  configured: boolean;
  message: string;
}

export interface CalendarProviderInfo {
  provider: CalendarAccount["provider"];
  availability: { available: boolean; reason: string | null };
  capabilities: {
    calendarDiscovery: boolean;
    incrementalSync: boolean;
    conditionalUpdates: boolean;
    conditionalDeletes: boolean;
    idempotentCreation: boolean;
    renameCalendars: boolean;
    moveEvents: boolean;
    listAccess?: boolean;
    manageAccess?: boolean;
  };
}

export interface CalDavLogin {
  url: string;
  username: string;
  password: string;
}

export type SubscriptionOutcome = "subscribed" | "privateNetwork" | "failed";

export type AccountOperation =
  | { kind: "connect" }
  | { kind: "connectCalDav" }
  | { kind: "connectOutlook" }
  | { kind: "subscribe" }
  | { kind: "reconnect"; accountId: string }
  | { kind: "sync"; accountId: string }
  | {
      kind: "disconnect";
      accountId: string;
      operationId: string;
      stage: DisconnectStage;
    };

export type DisconnectStage =
  | "waitingForSynchronization"
  | "preparingDisconnect"
  | "disconnecting"
  | "removingLocalCredentialsAndData"
  | "completed"
  | "cancelled"
  | "failed";

export interface DisconnectProgress {
  operationId: string;
  stage: DisconnectStage;
}

export interface CalendarAccountsController {
  accounts: CalendarAccount[];
  providers: CalendarProviderInfo[];
  setup: GoogleSetupStatus | null;
  loading: boolean;
  loadError: string | null;
  subscriptionError: string | null;
  operationError: string | null;
  notice: string | null;
  operation: AccountOperation | null;
  canceling: boolean;
  refresh: () => Promise<void>;
  connect: () => Promise<boolean>;
  connectCalDav: (login: CalDavLogin) => Promise<boolean>;
  connectOutlook: () => Promise<boolean>;
  subscribe: (url: string, allowPrivate: boolean) => Promise<SubscriptionOutcome>;
  reconnect: (accountId: string, manageCalendars?: boolean) => Promise<boolean>;
  cancel: () => Promise<void>;
  synchronize: (accountId: string) => Promise<boolean>;
  disconnect: (accountId: string, discardChanges?: number) => Promise<boolean>;
  cancelDisconnect: () => Promise<boolean>;
}

export interface CalendarSyncStatus {
  accountId: string;
  calendarId: string;
  lastSuccessAt: string | null;
  lastAttemptAt: string | null;
  error: string | null;
  pendingCount: number;
  conflictCount: number;
}

export interface CalendarSyncReport {
  outcome: "successful" | "partiallySuccessful" | "failed" | "deferred" | "coalesced";
  accountsProcessed: number;
  statuses: CalendarSyncStatus[];
  changed: boolean;
  sqliteCommitted: boolean;
  inserted: number;
  updated: number;
  deleted: number;
  fullSyncs: number;
  incrementalSyncs: number;
  successfulCalendars: number;
  deferredCalendars: number;
}

export type ConflictResolution = "keepLocal" | "useRemote" | "keepBoth" | "retry";

export interface ConflictEvent {
  title: string;
  allDay: boolean;
  startsAt: string;
  endsAt: string;
  location: string | null;
  description: string | null;
}

export interface SyncConflict {
  summary: {
    id: string;
    revision: string;
    accountId: string;
    accountEmail: string;
    calendarId: string;
    calendarName: string;
    title: string;
    kind: "updatedOnBoth" | "localUpdateRemoteDelete" | "localDeleteRemoteUpdate" | "deletedOnBoth";
    state: "open" | "queued" | "failed" | "completed";
  };
  local: ConflictEvent | null;
  remote: ConflictEvent | null;
  localDeleted: boolean;
  remoteDeleted: boolean;
  canKeepLocal: boolean;
  canUseRemote: boolean;
  canUseGoogle?: boolean;
  canKeepBoth: boolean;
  moveDestination?: string | null;

  seriesScope?: "following" | "series";

  partlyApplied?: boolean;
}

export interface ConflictResolutionResult {
  queued: boolean;
  changed: boolean;
}
