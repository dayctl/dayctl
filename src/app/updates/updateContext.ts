import { createContext } from "react";

import type { UpdateState } from "./update.types";

export interface UpdateController {
  supported: boolean;
  state: UpdateState;
  noticeVisible: boolean;
  check: () => Promise<void>;
  download: () => Promise<void>;
  retry: () => Promise<void>;
  install: () => Promise<boolean>;
  retryActivation: () => Promise<boolean>;
  registerInstallSafety: (guard: () => (() => void) | null) => () => void;
  requestQuit: () => Promise<void>;
  dismiss: () => void;
}

export const UpdateContext = createContext<UpdateController>({
  supported: false,
  state: { status: "idle" },
  noticeVisible: false,
  check: () => Promise.resolve(),
  download: () => Promise.resolve(),
  retry: () => Promise.resolve(),
  install: () => Promise.resolve(false),
  retryActivation: () => Promise.resolve(false),
  registerInstallSafety: () => () => undefined,
  requestQuit: () => Promise.resolve(),
  dismiss: () => undefined,
});
