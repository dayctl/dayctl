import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export const tauriAgendaWindow = {
  isCurrent: (): boolean => new URLSearchParams(window.location.search).get("window") === "agenda",
  close: (): Promise<void> => invoke("close_agenda"),
  resize: (height: number, scale: number): Promise<void> =>
    invoke("resize_agenda", { height, scale }),
  showMainWindow: (): Promise<void> => invoke("show_main_window"),
  quit: (): Promise<void> => invoke("request_quit"),
  subscribeToShown(handler: () => void): () => void {
    if (!isTauri()) return () => undefined;

    const unlisten = listen("dayctl://agenda-shown", handler);

    return () => void unlisten.then((stop) => stop()).catch(() => undefined);
  },
};
