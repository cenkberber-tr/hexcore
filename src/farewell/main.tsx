// The farewell version's entry: its one page, nothing of the app.
import React from "react";
import ReactDOM from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { loadClientFonts } from "@/clientFonts";
import { currentLang } from "@/i18n";
import { useSettings } from "@/stores/settings";
import { Farewell } from "./Farewell";
import "@/index.css";

// No opening animation here: its curtain (host/clientHost.ts) would stay over the page.
delete document.documentElement.dataset.intro;
document.documentElement.lang = currentLang();
loadClientFonts();
document.documentElement.classList.toggle("reduce-motion", useSettings.getState().reduceMotion);
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Farewell />
  </React.StrictMode>,
);
void invoke("ui_report", { stuck: false }).catch(() => undefined);
