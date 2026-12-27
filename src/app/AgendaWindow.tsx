import { AgendaPanel } from "../features/agenda/AgendaPanel";
import { tauriCalendarRepository } from "../platform/tauri/tauriCalendarRepository";
import { tauriEventRepository } from "../platform/tauri/tauriEventRepository";
import { PreferencesProvider } from "./preferences/PreferencesProvider";

import "../design-system/global.css";

export function AgendaWindow() {
  return (
    <PreferencesProvider ownsLastView={false} hasSidebar={false}>
      <AgendaPanel repository={tauriEventRepository} calendarRepository={tauriCalendarRepository} />
    </PreferencesProvider>
  );
}
