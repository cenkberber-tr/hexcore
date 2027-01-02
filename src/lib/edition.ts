// Which Hexcore this build is (set by scripts/release.mjs).
//
// Since 2027-01 the maintainer keeps Hexcore for themself: an ordinary build is their own copy and never looks for
// updates, so the farewell version can't reach it. Only a public release is built with VITE_UPDATES=1.

/** Looks for new versions on GitHub and offers them. */
export const UPDATES = import.meta.env.VITE_UPDATES === "1";
