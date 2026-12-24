import { create } from "zustand";
import { CLIENT_HOST } from "@/host/clientHost";

/** Whether the opening in Hexcore's own window is over (inside the client nothing waits for it). */
export const useOpening = create<{ over: boolean }>(() => ({ over: !!CLIENT_HOST }));
