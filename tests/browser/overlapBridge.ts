export interface FixtureBridge {
  handlers: Record<string, (args: never) => unknown>;
  emit: (event: string) => void;
  calls: [string, unknown][];
}

export function installFixtureBridge() {
  const listeners = new Map<string, number[]>();
  const callbacks: ((event: object) => void)[] = [];
  const handlers: FixtureBridge["handlers"] = {};
  const calls: FixtureBridge["calls"] = [];
  const emit = (event: string) => {
    for (const id of listeners.get(event) ?? []) callbacks[id]?.({ event, id, payload: null });
  };

  Object.assign(window, {
    fixture: { handlers, emit, calls },
    isTauri: true,
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => undefined },
    __TAURI_INTERNALS__: {
      metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
      transformCallback: (callback: (event: object) => void) => callbacks.push(callback) - 1,
      unregisterCallback: () => undefined,
      invoke: (command: string, args: never) => {
        calls.push([command, args]);
        if (command === "open_settings_window") return Promise.reject(new Error("unavailable"));
        if (command === "plugin:event|listen") {
          const { event, handler } = args as { event: string; handler: number };
          listeners.set(event, [...(listeners.get(event) ?? []), handler]);
          return Promise.resolve(handler);
        }
        return Promise.resolve(handlers[command]?.(args));
      },
    },
  });
}
