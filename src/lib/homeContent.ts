// The client's LoL home page, read from the client (tested 2026-12-12):
// GET /lol-activity-center/v1/content/client-nav lists the left menu (title,
// icon, the picture shown behind the selected item, when it ends, and what it
// opens), and GET /lol-activity-center/v1/content/{tabId} gives a page as
// "blades": a masthead (backdrop picture, supertitle, title, description,
// buttons), the page's footer buttons and, for skin pages, a gallery of skins.

export interface HomeImage {
  /** Missing for a video backdrop, which has `sources` and a `thumbnail` picture instead. */
  url?: string;
  mimeType?: string;
  type?: string;
  sources?: { src: string; type?: string }[];
  thumbnail?: HomeImage;
}

export interface HomeAction {
  type: string;
  payload?: Record<string, unknown>;
}

export interface HomeLink {
  title: string;
  media?: HomeImage;
  displayType?: string;
  action?: HomeAction;
}

export interface HomeNavItem {
  id: string;
  navigationItemID: string;
  title: string;
  endsAt?: string;
  icon?: HomeImage;
  background?: HomeImage;
  action: HomeAction;
}

interface MastheadBlade {
  type: "leagueClientMastheadContentBlock";
  templateType?: string;
  backdrop?: { background?: HomeImage };
  header?: { supertitle?: string; title?: string; subtitle?: string; media?: HomeImage; description?: { body?: string }; links?: HomeLink[] };
  helpLink?: HomeLink;
}
interface TabContentBlade {
  type: "leagueClientTabContent";
  footerLinks?: HomeLink[];
  leagueClientTabContentGroups?: { tabLabel?: string; ctas?: HomeLink[]; hasCampaignTracker?: boolean; campaignTracker?: { campaignId?: string } }[];
}
interface GalleryBlade {
  type: "mediaGallery";
  items?: { mediaGalleryItemID: string; header?: { title?: string; links?: HomeLink[] } }[];
}
type Blade = MastheadBlade | TabContentBlade | GalleryBlade | { type: string };

export interface HomePageContent {
  blades?: Blade[];
}

/** A skin the page's gallery offers. */
export interface HomeSkin {
  id: number;
  /** The page's own name, in English with a leading "*"; the app shows the localized one. */
  fallbackName: string;
  /** The page's own picture of it, when it has one (the splash art otherwise). */
  picture: string | null;
}

/** A tab of picture cards at the bottom right (Clash's "Schedule" and "Tickets"). */
export interface HomeCardGroup {
  label: string;
  cards: HomeLink[];
}

/** A page reduced to what the app draws. */
export interface HomePage {
  /** The picture behind the page (a video's still when the page has a video). */
  backdrop: string | null;
  /** The page's backdrop video (e.g. a skin's music video), played muted as in the client. */
  backdropVideo: string | null;
  supertitle: string;
  title: string;
  /** The title as a picture, shown in place of the text (Clash). */
  titleImage: string | null;
  /** Under the title; may have line breaks. */
  subtitle: string;
  /** The description as plain text (the client sends a little HTML). */
  description: string;
  buttons: HomeLink[];
  help: HomeLink | null;
  skins: HomeSkin[];
  cardGroups: HomeCardGroup[];
  /** Only on Ranked: the mission series with the season's rewards, and its wide banners. */
  ranked: { series: string | null; banners: HomeLink[] } | null;
}

/** "<p>Text&nbsp;here</p>" → "Text here". */
export function plainText(html: string | undefined): string {
  if (!html) return "";
  if (!/[<&]/.test(html)) return html.replace(/\s+/g, " ").trim();
  const doc = new DOMParser().parseFromString(html, "text/html");
  return (doc.body.textContent ?? "").replace(/\s+/g, " ").trim();
}

export function toHomePage(content: HomePageContent | undefined): HomePage {
  const blades = content?.blades ?? [];
  const head = blades.find((b): b is MastheadBlade => b.type === "leagueClientMastheadContentBlock");
  const tab = blades.find((b): b is TabContentBlade => b.type === "leagueClientTabContent");
  const gallery = blades.find((b): b is GalleryBlade => b.type === "mediaGallery");
  const skins: HomeSkin[] = [];
  for (const item of gallery?.items ?? []) {
    const link = item.header?.links?.find((l) => l.action?.type === "lc_store_paw" && l.action.payload?.inventoryType === "CHAMPION_SKIN");
    const id = Number(link?.action?.payload?.itemId);
    if (Number.isFinite(id) && id > 0) skins.push({ id, fallbackName: (item.header?.title ?? "").replace(/^\*/, ""), picture: link?.media?.url ?? null });
  }
  // Buttons that do something: the masthead's (skin pages have a bare "Buy now") and the footer's.
  const buttons = [...(head?.header?.links ?? []), ...(tab?.footerLinks ?? [])].filter((l) => l.title);
  // Ranked sends its carousel's pictures here too: wide banners, not cards (RankedPanel).
  const groups = tab?.leagueClientTabContentGroups ?? [];
  const ranked = head?.templateType === "ranked"
    ? { series: groups.find((g) => g.hasCampaignTracker)?.campaignTracker?.campaignId ?? null, banners: groups.flatMap((g) => g.ctas ?? []).filter((c) => c.title && c.media?.url) }
    : null;
  const cardGroups = (ranked ? [] : groups)
    .map((g) => ({ label: g.tabLabel ?? "", cards: (g.ctas ?? []).filter((c) => c.title && c.media?.url) }))
    .filter((g) => g.cards.length > 0);
  return {
    backdrop: head?.backdrop?.background?.url ?? head?.backdrop?.background?.thumbnail?.url ?? null,
    backdropVideo: head?.backdrop?.background?.sources?.find((s) => !s.type || s.type.startsWith("video/"))?.src ?? null,
    supertitle: head?.header?.supertitle ?? "",
    title: head?.header?.title ?? "",
    titleImage: head?.header?.media?.url ?? null,
    subtitle: (head?.header?.subtitle ?? "").split(/<br\s*\/?>/i).map(plainText).filter(Boolean).join("\n"),
    description: plainText(head?.header?.description?.body),
    buttons,
    help: head?.helpLink ?? null,
    skins,
    cardGroups,
    ranked,
  };
}

/** The client drops a page once it has ended. */
export function hasEnded(iso: string | undefined, now = Date.now()): boolean {
  return !!iso && Date.parse(iso) <= now;
}

/** Ends within two days: the client marks its menu entry with a clock. */
export function isEnding(iso: string | undefined, now = Date.now()): boolean {
  return !!iso && !hasEnded(iso, now) && Date.parse(iso) - now <= 2 * 86_400_000;
}

/** "3g. 15sa." style time left until `iso`, or "" when it has passed or is unknown. */
export function timeLeftParts(iso: string | undefined, now = Date.now()): { days: number; hours: number } | null {
  if (!iso) return null;
  const ms = Date.parse(iso) - now;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const hours = Math.floor(ms / 3_600_000);
  return { days: Math.floor(hours / 24), hours: hours % 24 };
}
