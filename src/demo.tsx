import React from "react";
import ReactDOM from "react-dom/client";
import { DemoApp } from "./app/demo/DemoApp";
import { readDemoPreferences } from "./app/demo/demoPreferences";
import { guardHostPage } from "./app/demo/guardHostPage";
import { replaceBrowserStorage } from "./app/demo/memoryStorage";
import { savePreferences } from "./app/preferences/preferences";
import "virtual:dayctl-fonts.css";
import "virtual:dayctl-themes.css";

replaceBrowserStorage(window);
savePreferences(readDemoPreferences(window.location.search));
guardHostPage();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <DemoApp />
  </React.StrictMode>,
);
