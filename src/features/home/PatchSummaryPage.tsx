// LoL › Patch Summary: what a patch did to you. Your champions (season matches, mastery,
// favourites) and the items you build, each marked buffed, nerfed or changed, with the official
// notes of those that were touched. The notes are Riot's; the mark is read from their numbers.
import { useMemo, useRef, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Minus, ScrollText } from "lucide-react";
import { RequiresClient } from "@/components/RequiresClient";
import { RoundChampionIcon } from "@/components/league";
import { FadeSwitch } from "@/components/motion";
import { GameImage, InlineError, PageHeader, Select, Spinner, Tabs } from "@/components/ui";
import { ChangeCard, PatchContent } from "@/features/patchnotes/PatchNotesPage";
import { fmtDate, useEntityIds, useEntityOpeners, usePatchDoc, usePatchList } from "@/features/patchnotes/usePatches";
import { useChampions } from "@/hooks/useGameData";
import { useMyPlay } from "@/hooks/useMyPlay";
import { openChampion } from "@/lib/links";
import { changeBlocks, entityKey, safeImage, type ChangeBlock, type PatchDoc, type PatchEntry } from "@/lib/patchNotes";
import { buildsOften, countPlay, inTab, MODE_SECTION, modeTabs, PLAY_MODES, topChampions, verdictOf, type PlayedGame, type PlayMode, type Verdict } from "@/lib/patchSummary";
import { useNav } from "@/stores/navigation";
import { setSessionValue, useSessionState } from "@/stores/sessionState";
import { localeTag, t, tk, useLang } from "@/i18n";

const VERDICT: Record<Verdict, { label: string; color: string; icon: ReactNode }> = {
  buff: { label: tk("Buffed"), color: "#0acbe6", icon: <ArrowUp size={11} strokeWidth={3} /> },
  nerf: { label: tk("Nerfed"), color: "#e84057", icon: <ArrowDown size={11} strokeWidth={3} /> },
  mixed: { label: tk("Buffed and nerfed"), color: "#c8aa6e", icon: <ArrowUpDown size={11} strokeWidth={3} /> },
  changed: { label: tk("Changed"), color: "#a09b8c", icon: <Minus size={11} strokeWidth={3} /> },
};
const MODE: Record<PlayMode, string> = { rift: tk("Summoner's Rift"), aram: tk("ARAM"), mayhem: tk("ARAM: Mayhem"), arena: tk("Arena"), other: tk("Other modes") };
const day = (at: number) => new Date(at).toLocaleDateString(localeTag(), { day: "numeric", month: "long", year: new Date(at).getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
/** Patches to choose from; older ones are in Patch Notes. */
const PATCHES = 12;

interface Touched {
  id: number;
  block: ChangeBlock;
  verdict: Verdict;
}

export default function PatchSummaryPage() {
  return (
    <>
      <PageHeader title={t("Patch Summary")} />
      <RequiresClient>
        <Summary />
      </RequiresClient>
    </>
  );
}

const loading = (
  <div className="flex h-60 items-center justify-center">
    <Spinner size={26} />
  </div>
);

function Summary() {
  const { list, error } = usePatchList();
  const [path, setPath] = useSessionState<string | null>("patchSummary.path", null);
  const entry = list?.find((p) => p.path === path) ?? list?.[0];
  const { doc, error: docError } = usePatchDoc(entry?.path ?? null);
  if (error) return <InlineError message={error} />;
  if (!list) return loading;
  if (!entry) return <p className="pt-[60px] text-center text-[13px] text-grey-1">{t("No patch notes found")}</p>;
  return (
    <div className="flex flex-col gap-[22px]">
      <Head entry={entry} doc={doc} list={list} onPick={setPath} />
      {docError ? <InlineError message={docError} /> : <FadeSwitch id={doc ? entry.path : "loading"}>{doc ? <Mine doc={doc} /> : loading}</FadeSwitch>}
    </div>
  );
}

function Head({ entry, doc, list, onPick }: { entry: PatchEntry; doc: PatchDoc | null; list: PatchEntry[]; onPick: (path: string) => void }) {
  const banner = doc?.banner ?? safeImage(entry.image);
  return (
    <div className="lol-panel relative overflow-hidden">
      {banner && <GameImage src={banner} alt="" className="absolute inset-0 h-full w-full object-cover opacity-35" />}
      <div className="absolute inset-0 bg-gradient-to-r from-hex-black via-hex-black/80 to-transparent" />
      <div className="relative flex min-h-[112px] items-end justify-between gap-4 p-[22px]">
        <div>
          <div className="text-[12px] font-bold text-gold-soft">{fmtDate(doc?.date || entry.date)}</div>
          <h2 className="mt-[4px] font-display text-[24px] font-bold leading-[28px] tracking-[0.02em] text-gold-1">{t("What patch {patch} did to you", { patch: entry.patch })}</h2>
        </div>
        <div className="flex shrink-0 items-center gap-[10px]">
          <Select size="sm" className="w-[96px]" aria-label={t("Patch")} value={entry.path} onChange={onPick} options={list.slice(0, PATCHES).map((p) => ({ value: p.path, label: p.patch }))} />
          <button
            type="button"
            className="lol-btn h-[32px] px-[14px] text-[11px]"
            onClick={() => {
              setSessionValue("patchnotes.tab", "read");
              setSessionValue("patchnotes.path", entry.path);
              useNav.getState().go("patch-notes");
            }}
          >
            <ScrollText size={12} /> {t("All the notes")}
          </button>
        </div>
      </div>
    </div>
  );
}

function Mark({ verdict }: { verdict: Verdict }) {
  const v = VERDICT[verdict];
  return (
    <span className="inline-flex items-center gap-[5px] border px-[8px] py-[3px] text-[11px] font-bold" style={{ color: v.color, borderColor: `${v.color}66`, background: `${v.color}14` }} title={t("Read from the numbers in the notes")}>
      {v.icon} {t(v.label)}
    </span>
  );
}

function Mine({ doc }: { doc: PatchDoc }) {
  const lang = useLang();
  const champions = useChampions();
  const { champs, items, error } = useEntityIds();
  const openerFor = useEntityOpeners();
  const { play: allPlay, top: allTop, ready } = useMyPlay();
  const modes = useMemo(() => modeTabs(allPlay.list), [allPlay]);
  const [asked, setMode] = useSessionState<PlayMode | "all">("patchSummary.mode", "all");
  const mode = modes.some((m) => m.id === asked) ? (asked as PlayMode) : "all";
  const play = useMemo(() => (mode === "all" ? allPlay : countPlay(inTab(allPlay.list, mode, modes))), [allPlay, mode, modes]);
  // In one mode only what you played there; over all of them mastery and favourites fill up.
  const top = useMemo(() => (mode === "all" ? allTop : topChampions(play, [], [])), [allTop, play, mode]);
  const cards = useRef(new Map<number, HTMLDivElement>());

  const all = useMemo(() => {
    const out = { champions: [] as Touched[], items: [] as Touched[] };
    for (const { block } of changeBlocks(doc)) {
      const key = entityKey(block.title);
      const champ = champs.get(key);
      const item = champ ? undefined : items?.get(key);
      const verdict = verdictOf(block, lang);
      if (champ) out.champions.push({ id: champ, block, verdict });
      else if (item) out.items.push({ id: Number(item), block, verdict });
    }
    return out;
  }, [doc, champs, items, lang]);

  if (error) return <InlineError message={error} />;
  if (!ready || !champions || !champs.size || !items) return loading;

  const mine = all.champions.filter((c) => top.includes(c.id)).sort((a, b) => top.indexOf(a.id) - top.indexOf(b.id));
  const built = all.items.filter((i) => play.items.has(i.id)).sort((a, b) => play.items.get(b.id)! - play.items.get(a.id)!);
  const often = built.filter((i) => buildsOften(play.items.get(i.id)!, play.list.length));
  const rarely = built.filter((i) => !often.includes(i));
  /** What says that you use it: the modes, the champion and the last time. */
  const use = (list: PlayedGame[], item: boolean) => {
    if (!list.length) return null;
    const name = (id: number) => champions.get(id)?.name ?? "";
    const per = PLAY_MODES.map((id) => [id, list.filter((g) => g.mode === id).length] as const).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    const where = per.length === 1 ? t(MODE[per[0]![0]]) : per.map(([id, n]) => `${t(MODE[id])} ${n}`).join(", ");
    const most = item ? [...countPlay(list).champions].sort((a, b) => b[1].games - a[1].games)[0] : undefined;
    const who = most ? (list.length === 1 || most[1].games === list.length ? name(most[0]) : t("mostly with {champion}", { champion: name(most[0]) })) : "";
    const when = list.length === 1 ? day(list[0]!.at) : t("last on {date}", { date: day(list[0]!.at) });
    return [where, who, when].filter(Boolean).join(" · ");
  };
  const championUse = (id: number) => use(play.list.filter((g) => g.championId === id), false) ?? t("Here for your mastery or as a favorite; no saved game with it.");
  const itemUse = (id: number) => use(play.list.filter((g) => g.items.has(id)), true);
  const ownSection = (id: PlayMode) => doc.sections.find((s) => s.id === MODE_SECTION[id] && s.blocks.length > 0);
  const own = mode === "all" ? undefined : ownSection(mode);
  const withOwn = mode === "all" ? modes.filter((m) => ownSection(m.id)) : [];
  const others = all.champions.filter((c) => !top.includes(c.id));
  const touched = new Map(mine.map((c) => [c.id, c.verdict]));
  // Those the patch touched come first, each part in the order you play them.
  const strip = [...top.filter((id) => touched.has(id)), ...top.filter((id) => !touched.has(id))];
  const games = (id: number) => {
    const p = play.champions.get(id);
    return p ? t("{n} games · {wr}% wins", { n: p.games, wr: Math.round((p.wins / p.games) * 100) }) : null;
  };

  const card = (c: Touched, note: string | null, why: string | null) => (
    <div
      key={`${c.id}-${c.block.id}`}
      className="scroll-mt-[12px]"
      ref={(el) => {
        if (el) cards.current.set(c.id, el);
        else cards.current.delete(c.id);
      }}
    >
      <ChangeCard
        block={c.block}
        onOpen={openerFor(c.block.title)}
        aside={
          <div className="flex items-center gap-[12px]">
            <span className="text-right text-[12px] leading-[16px]">
              {note && <span className="block text-grey-1">{note}</span>}
              {why && <span className="block text-grey-faint">{why}</span>}
            </span>
            <Mark verdict={c.verdict} />
          </div>
        }
      />
    </div>
  );

  const oldest = allPlay.list[allPlay.list.length - 1];
  return (
    <div className="flex flex-col gap-[24px]">
      {oldest && (
        <div>
          <Tabs value={mode} onChange={setMode} tabs={[{ id: "all" as const, n: allPlay.list.length }, ...modes.map((m) => ({ id: m.id, n: m.games }))].map(({ id, n }) => ({ id, label: `${id === "all" ? t("All modes") : t(MODE[id])} (${n})` }))} />
          <p className="mt-[10px] text-[12px] leading-[17px] text-grey-1">
            {t("Based on your {n} games saved since {date}.", { n: play.list.length, date: day(oldest.at) })} {t("Champion and item changes are the general ones; what changed in one mode only is in that mode's tab.")}
          </p>
          {withOwn.length > 0 && (
            <div className="mt-[8px] flex flex-wrap items-center gap-x-[14px] gap-y-[6px] text-[12px]">
              <span className="text-grey-1">{t("Modes you play with changes of their own:")}</span>
              {withOwn.map((m) => (
                <button key={m.id} type="button" onClick={() => setMode(m.id)} className="font-bold text-gold-2 transition-colors duration-150 hover:text-gold-1">
                  {t(MODE[m.id])}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <FadeSwitch id={mode}>
      <div className="flex flex-col gap-[24px]">
      <section>
        <Title>{t("Your champions")}</Title>
        {top.length === 0 ? (
          <Quiet>{t("Play a few games and your champions show here.")}</Quiet>
        ) : (
          <div className="flex flex-wrap gap-x-[9px] gap-y-[12px]">
            {strip.map((id) => {
              const verdict = touched.get(id);
              const name = champions.get(id)?.name ?? "";
              return (
                <button
                  key={id}
                  type="button"
                  data-sound="gridClick"
                  title={[name, verdict ? t(VERDICT[verdict].label) : t("Not changed in this patch"), games(id)].filter(Boolean).join(" · ")}
                  aria-label={name}
                  onClick={() => (verdict ? cards.current.get(id)?.scrollIntoView({ behavior: "smooth", block: "start" }) : openChampion(id))}
                  className={`relative transition-[opacity,filter] duration-150 hover:opacity-100 hover:brightness-125 ${verdict ? "" : "opacity-40"}`}
                >
                  <RoundChampionIcon id={id} size={44} />
                  {verdict && (
                    <span className="absolute -bottom-[3px] -right-[3px] flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 border-hex-black text-hex-black" style={{ background: VERDICT[verdict].color }}>
                      {VERDICT[verdict].icon}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
        {top.length > 0 && mine.length === 0 && <Quiet>{t("None of your champions changed in this patch.")}</Quiet>}
        {mine.length > 0 && <div className="mt-[16px] flex flex-col gap-[12px]">{mine.map((c) => card(c, games(c.id), championUse(c.id)))}</div>}
      </section>

      <section>
        <Title>{t("Items you build")}</Title>
        {often.length ? <div className="flex flex-col gap-[12px]">{often.map((i) => card(i, t("In {n} of your games", { n: play.items.get(i.id)! }), itemUse(i.id)))}</div> : <Quiet>{t("No item you build often changed in this patch.")}</Quiet>}
      </section>

      {rarely.length > 0 && (
        <section>
          <Title>{t("Items you rarely build")}</Title>
          <div className="flex flex-col gap-[12px]">{rarely.map((i) => card(i, t("Only in {n} of your {all} games", { n: play.items.get(i.id)!, all: play.list.length }), itemUse(i.id)))}</div>
        </section>
      )}

      {own && (
        <section>
          <Title>{t("Only in {mode}", { mode: t(MODE[mode as PlayMode]) })}</Title>
          {own.blocks.map((b, i) => (b.kind === "change" ? <ChangeCard key={i} block={b} /> : <PatchContent key={i} node={b.node} />))}
        </section>
      )}

      {others.length > 0 && (
        <section>
          <Title>{t("Other champions that changed")}</Title>
          {/* Grouped by what happened to them, so who got stronger reads at a glance. */}
          <div className="flex flex-col gap-[12px]">
            {(Object.keys(VERDICT) as Verdict[]).map((v) => {
              const group = others.filter((c) => c.verdict === v);
              if (!group.length) return null;
              return (
                <div key={v} className="grid grid-cols-[110px_minmax(0,1fr)] items-start gap-[12px]">
                  <span className="pt-[6px]">
                    <Mark verdict={v} />
                  </span>
                  <div className="flex flex-wrap gap-[8px]">
                    {group.map((c) => (
                      <button key={`${c.id}-${c.block.id}`} type="button" data-sound="gridClick" title={c.block.title} aria-label={c.block.title} onClick={() => openChampion(c.id)} className="transition-[filter] duration-150 hover:brightness-125">
                        <RoundChampionIcon id={c.id} size={34} />
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
      </div>
      </FadeSwitch>
    </div>
  );
}

function Title({ children }: { children: ReactNode }) {
  return <h3 className="mb-[12px] font-display text-[16px] font-bold uppercase tracking-[0.05em] text-gold-1">{children}</h3>;
}

function Quiet({ children }: { children: ReactNode }) {
  return <p className="mt-[10px] text-[13px] text-grey-1">{children}</p>;
}
