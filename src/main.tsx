import React from "react";
import ReactDOM from "react-dom/client";
import App from "./app/App";
import "virtual:dayctl-fonts.css";
import "virtual:dayctl-themes.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
