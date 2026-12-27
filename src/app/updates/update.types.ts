import type { UpdateKind } from "./updatePolicy";

export type UpdateInstallMode = "restart" | "quit";

export interface UpdateInfo {
  currentVersion: string;
  version: string;
  kind: UpdateKind;
  notes: string | null;
}

export type UpdateProgress =
  | { type: "indeterminate" }
  | {
      type: "determinate";
      downloaded: number;
      total: number;
    };

export type UpdateOperation = "check" | "download" | "install";

export type UpdateFailureReason = "signature" | "package" | "network" | "install" | "unknown";

export type UpdateState =
  | { status: "idle" }
  | { status: "checking"; update?: UpdateInfo }
  | { status: "upToDate" }
  | { status: "available"; update: UpdateInfo }
  | {
      status: "downloading";
      update: UpdateInfo;
      progress: UpdateProgress;
    }
  | { status: "ready"; update: UpdateInfo }
  | { status: "installing"; update: UpdateInfo }
  | { status: "installed"; update: UpdateInfo; activationPending?: boolean }
  | {
      status: "error";
      operation: UpdateOperation;
      reason: UpdateFailureReason;
      message: string;
      update?: UpdateInfo;
    };

export interface UpdateCandidate {
  currentVersion: string;
  version: string;
  notes: string | null;

  download: (onProgress: (progress: UpdateProgress) => void) => Promise<void>;

  install: () => Promise<void>;
  activate: (mode: UpdateInstallMode) => Promise<void>;

  dispose: () => Promise<void>;
}

export interface UpdateBackend {
  check: () => Promise<UpdateCandidate | null>;
}
