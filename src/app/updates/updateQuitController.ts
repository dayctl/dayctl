import type { UpdateManager } from "./updateManager";

type QuitManager = Pick<UpdateManager, "getSnapshot" | "isAutomaticPatchReady" | "install">;

interface QuitOptions {
  supported: boolean;
  automaticPatchUpdates: () => boolean;
  acquireLock: () => (() => void) | null;
}

export function createUpdateQuitController(
  manager: QuitManager,
  quitApplication: () => Promise<void>,
) {
  let pending = false;

  async function request(options: QuitOptions): Promise<void> {
    if (pending || manager.getSnapshot().status === "installing") {
      return;
    }

    pending = true;
    let completed = false;

    try {
      if (options.supported && options.automaticPatchUpdates() && manager.isAutomaticPatchReady()) {
        const installed = await manager.install(
          options.acquireLock,
          true,
          options.automaticPatchUpdates,
        );

        if (installed) {
          completed = true;
          return;
        }

        if (manager.getSnapshot().status === "error") {
          return;
        }
      }

      if (manager.getSnapshot().status === "installing") {
        return;
      }

      await quitApplication();
      completed = true;
    } catch {
      // Allow another quit request when quitting fails.
    } finally {
      if (!completed) {
        pending = false;
      }
    }
  }

  return {
    request,
    isPending: () => pending,
  };
}
