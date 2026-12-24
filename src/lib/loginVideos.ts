// Riot's own videos for the sign-in screen: the short cuts (about 10 to 40 s, most in 1080p and
// many with sound) that leagueoflegends.com plays on its news cards. Its Media, Esports and Game
// Updates pages list them with a title in the app's language, a picture and the full video's
// address, so new ones show up by themselves. A few champion trailers that only other languages'
// pages carry are named here. The list is kept for half a day: the pages are large.
// Page structure checked on 2026-12-20.
import { useEffect, useMemo, useState } from "react";
import { tk, useLang, type Lang } from "@/i18n";
import { newsPage } from "@/lib/patchNotes";
import type { BackdropKind } from "@/stores/settings";

export interface SiteVideo {
  key: string;
  kind: Exclude<BackdropKind, "skins" | "logins" | "own">;
  /** A title from the site, or with `named` an i18n key. */
  title: string;
  named?: boolean;
  video: string;
  image: string;
  /** The whole video, usually on YouTube. */
  link: string | null;
}

const CMS = "https://cmsassets.rgpub.io/sanity";
const NAMED: SiteVideo[] = [
  {
    key: "d03fdfe8cd3772d1ec88d3fb3c0e34cf6347ce79",
    kind: "champions",
    title: tk("Yunara's animated trailer"),
    named: true,
    video: `${CMS}/files/dsfx7636/news_live/d03fdfe8cd3772d1ec88d3fb3c0e34cf6347ce79.webm?accountingTag=LoL`,
    image: `${CMS}/images/dsfx7636/news_live/9926c2ae2511cf1855bdb2a5bdf61080d9f0cead-1920x1080.jpg?accountingTag=LoL`,
    link: "https://www.youtube.com/watch?v=i87HWkJ5vBM",
  },
  {
    key: "730df901dc70f83f51745003cb4810408016b463",
    kind: "champions",
    title: tk("Viktor, Herald of the Arcane"),
    named: true,
    video: `${CMS}/files/dsfx7636/news/730df901dc70f83f51745003cb4810408016b463.webm?accountingTag=LoL`,
    image: `${CMS}/images/dsfx7636/news/b1291c2159bfbd74a6ba94d0d521c43dcff845cf-1920x1080.jpg?accountingTag=LoL`,
    link: "https://www.youtube.com/watch?v=z1s4nlfGUlI",
  },
  {
    key: "1d6f82eda8b9ecbdde16d08b0af389f932751367",
    kind: "champions",
    title: tk("Mel's champion spotlight"),
    named: true,
    video: `${CMS}/files/dsfx7636/news/1d6f82eda8b9ecbdde16d08b0af389f932751367.webm?accountingTag=LoL`,
    image: `${CMS}/images/dsfx7636/news/10f41bdd3e0428dd26f5305e5afe28c71860e99c-1920x1080.jpg?accountingTag=LoL`,
    link: "https://www.youtube.com/watch?v=hECQiybsrsM",
  },
];

/** The YouTube video a link leads to. */
export function youtubeId(link: string | null): string | null {
  return link?.match(/^https:\/\/(?:www\.)?(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/)([\w-]{11})/)?.[1] ?? null;
}

// More than half of the site's files have no sound. Those found while playing are remembered; these
// were there on 2026-12-20 (the start of their keys, both languages).
const SILENT = (
  "d03fdfe8 730df901 1d6f82ed feb0ea9a b19f50cd e288b3d4 2816eef8 16f0c624 5bb05d1d 644d381a 8f3e13aa " +
  "fa1a0832 e5b6b719 087778cd afa119ae 325b974f 4a611356 7a59fc7b a88c3df8 6b2da751"
).split(" ");
const SILENT_KEY = "hexcore.loginVideos.silent";

function foundSilent(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(SILENT_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((k) => typeof k === "string") : [];
  } catch {
    return [];
  }
}

/** Whether this file is known to have no sound. */
export const isSilent = (key: string) => SILENT.includes(key.slice(0, 8)) || foundSilent().includes(key);

export function rememberSilent(key: string) {
  if (isSilent(key)) return;
  try {
    localStorage.setItem(SILENT_KEY, JSON.stringify([...foundSilent(), key].slice(-200)));
  } catch {
    /* storage full or off: found again next time */
  }
}

/** Another game, or the Classic mode: not for Hexcore. */
const NOT_OURS = /teamfight|\btft\b|classic|coliseum|kolezyum/i;
const WORLDS = /\bworlds\b|world championship|dünya şampiyona/i;
/** A champion's name in these is about a skin or a band, not the champion's own release. */
const NOT_A_RELEASE = /skin|kostüm|k\/da|gameplay|oynanış|\baram\b/i;

interface Card {
  title?: string;
  media?: { url?: string };
  imageMedia?: { url?: string };
  videoMedia?: { sources?: { src?: string }[] };
  tags?: { machineName?: string }[];
  product?: { machineName?: string };
  action?: { payload?: { url?: string } };
}

const onCms = (url: string | undefined) => (url?.startsWith(`${CMS}/`) ? url : null);

/** The cards of a news section that have a video, sorted into kinds. `champions`: names in the app's language. */
export function siteVideos(cards: Card[], section: string, champions: string[]): SiteVideo[] {
  const named = champions.map((n) => n.toLocaleLowerCase());
  const isChampion = (title: string) => {
    if (NOT_A_RELEASE.test(title)) return false;
    const words = ` ${title.toLocaleLowerCase().replace(/['’]s?\b/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ")} `;
    return named.some((n) => words.includes(` ${n.replace(/[^\p{L}\p{N}]+/gu, " ")} `));
  };
  return cards.flatMap((c) => {
    const title = c.title?.trim();
    const video = c.videoMedia?.sources?.map((s) => onCms(s.src)).find(Boolean);
    const image = onCms(c.imageMedia?.url) ?? onCms(c.media?.url);
    const key = video?.match(/([0-9a-f]{40})\./)?.[1];
    if (!title || !video || !image || !key) return [];
    if (NOT_OURS.test([title, c.product?.machineName, ...(c.tags ?? []).map((t) => t.machineName)].join(" ").replace(/_/g, " "))) return [];
    const kind = section === "esports" || WORLDS.test(title) ? "worlds" : isChampion(title) ? "champions" : "cinematics";
    const url = c.action?.payload?.url;
    const link = url?.startsWith("/") ? `https://www.leagueoflegends.com${url}` : url?.startsWith("https://") ? url : null;
    return [{ key, kind, title, video, image, link } satisfies SiteVideo];
  });
}

const CACHE_KEY = "hexcore.loginVideos";
const KEEP_MS = 12 * 60 * 60 * 1000;
const SECTIONS = ["media", "esports", "game-updates"];

interface Saved {
  lang: Lang;
  at: number;
  list: SiteVideo[];
}

function readSaved(lang: Lang): Saved | null {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null") as Saved | null;
    return saved?.lang === lang && Array.isArray(saved.list) ? saved : null;
  } catch {
    return null;
  }
}

async function load(lang: Lang, champions: string[]): Promise<SiteVideo[]> {
  // The British pages carry what the American ones do, and the esports videos too.
  const locale = lang === "tr" ? "tr-tr" : "en-gb";
  const pages = await Promise.allSettled(
    SECTIONS.map(async (section) => {
      const page = await newsPage(`/${locale}/news/${section}/`);
      const grid = page.blades?.find((b) => b.type === "articleCardGrid") as { items?: Card[] } | undefined;
      return siteVideos(grid?.items ?? [], section, champions);
    }),
  );
  const found = pages.flatMap((p) => (p.status === "fulfilled" ? p.value : []));
  if (!found.length) throw new Error("no videos found");
  const list = found.filter((v, i) => found.findIndex((w) => w.key === v.key) === i);
  // Half a list is shown, but not kept.
  if (pages.every((p) => p.status === "fulfilled")) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ lang, at: Date.now(), list } satisfies Saved));
    } catch {
      /* storage full or off: asked again next time */
    }
  }
  return list;
}

/** The videos, and whether the list is as full as it will get. `champions`: null while the names load. */
export function useSiteVideos(champions: string[] | null): { videos: SiteVideo[]; settled: boolean } {
  const lang = useLang();
  const [state, setState] = useState(() => {
    const saved = readSaved(lang);
    return { list: saved?.list ?? [], settled: !!saved?.list.length };
  });
  useEffect(() => {
    if (!champions) return;
    const saved = readSaved(lang);
    if (saved && Date.now() - saved.at < KEEP_MS) return setState({ list: saved.list, settled: true });
    let over = false;
    load(lang, champions)
      .then((list) => !over && setState({ list, settled: true }))
      .catch(() => !over && setState((s) => ({ ...s, settled: true })));
    return () => {
      over = true;
    };
  }, [lang, champions]);
  const videos = useMemo(() => [...state.list, ...NAMED.filter((n) => !state.list.some((v) => v.key === n.key))], [state.list]);
  return { videos, settled: state.settled };
}
