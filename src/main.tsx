import React from "react";
import ReactDOM from "react-dom/client";
import App from "./app/App";
import { AgendaWindow } from "./app/AgendaWindow";
import { SettingsWindow } from "./app/SettingsWindow";
import { tauriAgendaWindow } from "./platform/tauri/agendaWindow";
import { tauriSettingsWindow } from "./platform/tauri/settingsWindow";
import "virtual:dayctl-fonts.css";
import "virtual:dayctl-themes.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {tauriSettingsWindow.isCurrent() ? (
      <SettingsWindow />
    ) : tauriAgendaWindow.isCurrent() ? (
      <AgendaWindow />
    ) : (
      <App />
    )}
  </React.StrictMode>,
);
