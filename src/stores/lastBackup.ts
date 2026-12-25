// When Hexcore's settings were last saved to a file on this computer (Hexcore Settings › Backup).
import { create } from "zustand";
import { persist } from "@/stores/persist";

export const useLastBackup = create<{ at: number | null }>()(persist(() => ({ at: null as number | null }), { name: "hexcore.last-backup" }));
