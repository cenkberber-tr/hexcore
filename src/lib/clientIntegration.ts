// Hexcore inside the client (src-tauri/src/pengu.rs): its state, attaching and detaching, shared
// by Settings › Client and the first-start question.
import { invoke } from "@tauri-apps/api/core";
import { errorMessage } from "@/lib/format";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

export interface ClientIntegration {
  /** A Pengu is hooked into the client's start. */
  loader: boolean;
  /** Hexcore's plugin is in that Pengu. */
  plugin: boolean;
  /** The hooked Pengu is Hexcore's own (not another app's). */
  own: boolean;
  /** Hexcore's UI is shown inside the client. */
  view: boolean;
  connected: number;
  /** The first-start question was answered. */
  asked: boolean;
}

export const isAttached = (s: ClientIntegration) => s.loader && s.plugin;

export function readClientIntegration(): Promise<ClientIntegration> {
  return invoke<ClientIntegration>("client_integration_status");
}

function failed(e: unknown) {
  const msg = errorMessage(e);
  notify.error(msg.includes("DETACH_NOT_APPROVED") ? t("Windows did not approve the change; nothing was changed.") : msg);
}

/** Attaches Hexcore (Windows may ask for approval); true when it did. */
export async function attachToClient(): Promise<boolean> {
  try {
    await invoke("client_integration_attach");
    notify.success(t("Hexcore is attached; it opens inside the client the next time the client starts."));
    return true;
  } catch (e) {
    failed(e);
    return false;
  }
}

/** Detaches Hexcore (Windows asks for approval); true when it did. */
export async function detachFromClient(): Promise<boolean> {
  try {
    await invoke("client_integration_detach");
    notify.success(t("Hexcore is detached from the client"));
    return true;
  } catch (e) {
    failed(e);
    return false;
  }
}
