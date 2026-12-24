// The Objectives window: the client's missions over the page, not a page of their own.
import { create } from "zustand";

interface Objectives {
  open: boolean;
  show: () => void;
  hide: () => void;
}

export const useObjectives = create<Objectives>((set) => ({
  open: false,
  show: () => set({ open: true }),
  hide: () => set({ open: false }),
}));
