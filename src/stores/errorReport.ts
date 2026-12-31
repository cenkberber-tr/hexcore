// "Report a problem" (shell/ErrorReport.tsx): opened from its own section in Settings, and from the
// box a crashed page leaves, then with its error.
import { create } from "zustand";

interface ErrorReportStore {
  open: boolean;
  /** The crash it is about. */
  error: string | null;
  show: (error?: string | null) => void;
  hide: () => void;
}

export const useErrorReport = create<ErrorReportStore>((set) => ({
  open: false,
  error: null,
  show: (error = null) => set({ open: true, error }),
  hide: () => set({ open: false }),
}));
