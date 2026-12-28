// The pictures of the LoL tab's pages, asked for ahead, one after another, while the tab is open:
// a page then opens with its pictures there. Once per page and start; the browser keeps them.
import { skinFullSplashUrl } from "@/lib/assets";
import { toHomePage, type HomePageContent } from "@/lib/homeContent";
import { lcu } from "@/lib/lcu";

const asked = new Set<string>();
/** Skins of one page fetched ahead: the shown one and its neighbours. */
const SKINS = 5;

const load = (src: string) =>
  new Promise<void>((done) => {
    const img = new Image();
    img.onload = img.onerror = () => done();
    img.src = src;
  });

/** Runs until every page is done or `stop` is called; what is left is taken up again next time. */
export function preloadHomePages(ids: string[]): () => void {
  let alive = true;
  void (async () => {
    for (const id of ids) {
      if (!alive) return;
      if (asked.has(id)) continue;
      const content = await lcu.get<HomePageContent>(`/lol-activity-center/v1/content/${id}`).catch(() => null);
      if (!content) continue;
      const page = toHomePage(content);
      const pictures = [
        page.backdrop,
        page.titleImage,
        ...page.skins.slice(0, SKINS).map((s) => s.picture ?? skinFullSplashUrl(s.id)),
        ...page.cardGroups.flatMap((g) => g.cards.map((c) => c.media?.url)),
      ].filter((x): x is string => !!x);
      for (const src of pictures) {
        if (!alive) return;
        await load(src);
      }
      asked.add(id);
    }
  })();
  return () => {
    alive = false;
  };
}
