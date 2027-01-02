// Entry. In client mode (Hexcore's UI inside the client) clientHost stands in for Tauri and
// first copies the app's saved state into this frame; the stores read it when they load, so
// the app is imported only after that.
import { clientReady } from "./host/clientHost";

if (import.meta.env.VITE_FAREWELL === "1") void import("./farewell/main");
else void clientReady.then(() => import("./boot"));
