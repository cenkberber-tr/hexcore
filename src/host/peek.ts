// A key that puts Hexcore's view aside at once, so the client itself can be used, and brings it back. The
// view stays loaded and goes on working. It is the way out when something in Hexcore goes wrong, so it
// stands apart from the UI: it works while a page is broken, and the plugin around the frame hears the same
// key when this page no longer answers (pengu/hexcore-bridge, "The way out").
import { shortcutOf } from "@/lib/shortcut";
import { useAttachment } from "@/stores/attachment";
import { useSettings } from "@/stores/settings";
import { CLIENT_HOST } from "./clientHost";

export function installPeek() {
  if (!CLIENT_HOST || window.parent === window) return;
  const tell = (message: object) => window.parent.postMessage({ type: "hexcore-peek", ...message }, "*");
  const tellKeys = () => tell({ keys: useSettings.getState().peekKeys });
  tellKeys();
  useSettings.subscribe((s, old) => s.peekKeys !== old.peekKeys && tellKeys());
  window.addEventListener("message", (e) => {
    if (e.source === window.parent && e.data?.type === "hexcore-ping") tell({ alive: true });
  });
  window.addEventListener(
    "keydown",
    (e) => {
      if (useAttachment.getState().choosing || shortcutOf(e) !== useSettings.getState().peekKeys) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) tell({ toggle: true });
    },
    true,
  );
}
