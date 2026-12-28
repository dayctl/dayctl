import { vi } from "vitest";

import type { UpdateCandidate } from "./update.types";

export function createCandidate(version: string): UpdateCandidate {
  return {
    currentVersion: "0.1.5",
    version,
    notes: null,
    download: vi.fn(() => Promise.resolve()),
    install: vi.fn(() => Promise.resolve()),
    activate: vi.fn(() => Promise.resolve()),
    dispose: vi.fn(() => Promise.resolve()),
  };
}
