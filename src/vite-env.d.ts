/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "1" in a public release: it looks for updates (src/lib/edition.ts). */
  readonly VITE_UPDATES?: string;
  /** "1" in the farewell version: nothing but its one page (src/farewell/). */
  readonly VITE_FAREWELL?: string;
}
