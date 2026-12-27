import React from "react";
import ReactDOM from "react-dom/client";
import App from "./app/App";
import { SettingsWindow } from "./app/SettingsWindow";
import { tauriSettingsWindow } from "./platform/tauri/settingsWindow";
import "virtual:dayctl-fonts.css";
import "virtual:dayctl-themes.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {tauriSettingsWindow.isCurrent() ? <SettingsWindow /> : <App />}
  </React.StrictMode>,
);
