// Minimal i18n: English source strings are the keys; other languages map them.
// `pnpm i18n:check` lists any t()/tk() key missing from a dictionary.
import tr from "./tr.json";
import { useSettings, type LanguagePref } from "@/stores/settings";

export type Lang = "en" | "tr";

const DICTS: Record<Exclude<Lang, "en">, Record<string, string>> = { tr };

let address: { search: string; sys: string | null } = { search: "", sys: null };
/**
 * The computer's language. Inside the client (client mode) the page reports the client's
 * language, so the Hexcore app passes its own in the frame's address (`sys`).
 */
function systemLanguage(): string {
  // Asked for with every text drawn: the address is read only when it is another one.
  const search = typeof window !== "undefined" ? window.location.search : "";
  if (search !== address.search) address = { search, sys: new URLSearchParams(search).get("sys") };
  const passed = address.sys;
  return (passed || (typeof navigator !== "undefined" ? navigator.language : "en")).toLowerCase();
}

export function resolveLang(pref: LanguagePref): Lang {
  if (pref === "en" || pref === "tr") return pref;
  const sys = systemLanguage();
  return sys.startsWith("tr") ? "tr" : "en";
}

export function currentLang(): Lang {
  return resolveLang(useSettings.getState().language);
}

/** Hook for components that must react to language changes (the app root). */
export function useLang(): Lang {
  return resolveLang(useSettings((s) => s.language));
}

/** One English text with two meanings: "Objectives##window" reads "Objectives" and has its own translation. */
const english = (key: string) => key.replace(/##\w+$/, "");

type Vars = Record<string, string | number>;

function interpolate(s: string, vars?: Vars): string {
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}

/**
 * Translate an English UI string. The app root remounts on language change,
 * so calling this during render is enough to stay in sync.
 */
export function t(key: string, vars?: Vars): string {
  const lang = currentLang();
  const s = lang === "en" ? english(key) : (DICTS[lang][key] ?? english(key));
  return interpolate(s, vars);
}

/** Marks a string as a translation key without translating it yet (for constant tables). */
export const tk = (key: string) => key;

/** Locale tag for number/date formatting. */
export const localeTag = () => (currentLang() === "tr" ? "tr-TR" : "en-US");
