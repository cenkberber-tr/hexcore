import { create } from "zustand";
import type { ConnectionStatus, LcuEvent } from "@/lib/lcu";

type Listener = (e: LcuEvent) => void;

interface ConnectionStore {
  status: ConnectionStatus;
  /** Bumps every time a new connection is established, so queries refetch. */
  epoch: number;
  setStatus: (s: ConnectionStatus) => void;
  listeners: Set<Listener>;
  addListener: (l: Listener) => () => void;
  dispatch: (e: LcuEvent) => void;
}

export const useConnection = create<ConnectionStore>((set, get) => ({
  status: { state: "disconnected", port: null, pid: null, websocket: false, message: null },
  epoch: 0,
  setStatus: (s) =>
    set((prev) => ({
      status: s,
      epoch: s.state === "connected" && prev.status.state !== "connected" ? prev.epoch + 1 : prev.epoch,
    })),
  listeners: new Set(),
  addListener: (l) => {
    get().listeners.add(l);
    return () => get().listeners.delete(l);
  },
  dispatch: (e) => get().listeners.forEach((l) => l(e)),
}));

export const useIsConnected = () => useConnection((s) => s.status.state === "connected");

/** Asks open pages to read a path again: the client sends no event for some of the app's own changes. */
export const announceChange = (uri: string) => useConnection.getState().dispatch({ uri, eventType: "Update", data: null });
