// Profile › Highlights, the client's page (rcp-fe-lol-highlights): the clips you recorded from
// replays in a list on the left, the chosen one playing on the right with its name and date. A
// clip can be renamed, deleted and shown in its folder. Without clips: how to record one.
// Better than the client's: clips of any size play (it stops at 2 GB), as they come straight from
// the disk.
//
// Motion: the gold edge slides to the chosen clip; the player and name fade over to it.
import { useEffect, useId, useState } from "react";
import { motion } from "framer-motion";
import { RequiresClient } from "@/components/RequiresClient";
import { RoundChampionIcon } from "@/components/league";
import { DURATION, EASE, FadeSwitch } from "@/components/motion";
import { ConfirmDialog, InlineError, PageHeader, Spinner } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { accounts } from "@/lib/accounts";
import { errorMessage } from "@/lib/format";
import { badNameCharacter, clipOf, HIGHLIGHTS, HIGHLIGHTS_CONFIG, highlightUrl, MAX_HIGHLIGHT_NAME, type Highlight, type HighlightsConfig } from "@/lib/highlights";
import { lcu } from "@/lib/lcu";
import { onlyPlayer } from "@/lib/recentGames";
import type { CurrentSummoner, MatchDetail } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { localeTag, t } from "@/i18n";

const ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-highlights/global/default";

function ArtButton({ art, size, label, onClick }: { art: string; size: number; label: string; onClick: () => void }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} className="group/art relative block shrink-0" style={{ width: size, height: size }}>
      <span className="absolute inset-0 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${ART}/${art}.png)` }} />
      <span className="absolute inset-0 bg-contain bg-center bg-no-repeat opacity-0 transition-opacity duration-150 group-hover/art:opacity-100" style={{ backgroundImage: `url(${ART}/${art}${art.startsWith("icon") ? "-" : "_"}hover.png)` }} />
    </button>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center">
      <h3 className="text-center font-display text-[16px] font-bold uppercase leading-[22px] tracking-[0.05em] text-gold-1">
        <span className="mr-[8px] italic text-gold-soft">{n}</span>
        {title}
      </h3>
      <p className="mt-[10px] text-[13px] leading-[24px] tracking-[0.025em] text-grey-1">{children}</p>
    </div>
  );
}

const Inline = ({ art }: { art: string }) => <img src={`${ART}/${art}.png`} alt="" draggable={false} className="mx-[2px] inline h-[20px] w-[20px] align-[-20%]" />;

function Empty() {
  return (
    <div className="flex h-full flex-col justify-center gap-[34px] px-[30px]">
      <div className="text-center">
        <h2 className="font-display text-[24px] font-bold uppercase leading-[30px] tracking-[0.04em] text-gold-1">{t("Watch your recorded Highlights here")}</h2>
        <p className="mx-auto mt-[12px] max-w-[520px] text-[14px] leading-[24px] text-grey-1">{t("Highlights are clips you make from your replays, to keep and relive your best moments.")}</p>
      </div>
      <img src={`${ART}/decoration_line.png`} alt="" draggable={false} className="mx-auto max-w-full" />
      <div className="flex gap-[36px]">
        <Step n={1} title={t("Play a match")}>
          {t("After a match, download its replay with this button on the end of game screen or in Match History:")} <Inline art="replay_button_download_img" />
        </Step>
        <Step n={2} title={t("Record a Highlight")}>
          {t("Start the downloaded replay with this button:")} <Inline art="replay_button_watch_img" /> {t("Then record with this one, in the time controls at the bottom:")} <Inline art="record_button_img" />
        </Step>
        <Step n={3} title={t("Watch your Highlights")}>
          {t("Your clips are listed here to watch, rename and delete. This button shows where they are kept:")} <Inline art="btn_highlights_folder" />
        </Step>
      </div>
      <p className="text-center text-[12px] leading-[16px] text-gold-3">{t("If you changed where Highlights are kept, move the old ones to the new folder.")}</p>
    </div>
  );
}

function Player({ clip }: { clip: Highlight }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    highlightUrl(clip.id)
      .then((u) => alive && setUrl(u))
      .catch((e) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [clip.id]);
  return (
    <div className="flex h-[440px] items-center justify-center bg-black">
      {error ? (
        <div className="px-10">
          <InlineError message={error} />
        </div>
      ) : url ? (
        <video src={url} controls disablePictureInPicture className="h-full max-w-full" onError={() => setError(t("This Highlight couldn't be played. Its file may have been moved or deleted."))} />
      ) : (
        <Spinner size={28} />
      )}
    </div>
  );
}

function Name({ clip, bad, onRenamed }: { clip: Highlight; bad: string; onRenamed: () => Promise<unknown> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    const name = draft?.trim();
    if (!name || name === clip.name) return setDraft(null);
    const wrong = badNameCharacter(name, bad);
    if (wrong) return notify.error(t("A Highlight's name can't have {c}", { c: wrong }), t("These characters can't be used: {list}", { list: [...bad].join(" ") }));
    setBusy(true);
    try {
      await lcu.put(`${HIGHLIGHTS}/${clip.id}`, { ...clip, name });
      await onRenamed();
      setDraft(null);
    } catch (e) {
      notify.error(t("Could not rename the Highlight"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex h-[34px] items-center justify-center gap-[8px]">
      {draft === null ? (
        <>
          <h3 className="min-w-0 truncate pl-[28px] font-display text-[18px] font-bold leading-[24px] tracking-[0.04em] text-gold-1">{clip.name}</h3>
          <ArtButton art="icon-edit" size={20} label={t("Rename Highlight")} onClick={() => setDraft(clip.name)} />
        </>
      ) : (
        <>
          <input
            className="lol-input h-[32px] w-[360px]"
            value={draft}
            maxLength={MAX_HIGHLIGHT_NAME}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
              if (e.key === "Escape") setDraft(null);
            }}
            aria-label={t("Rename Highlight")}
          />
          <button type="button" className="lol-btn lol-btn-sm h-[32px]" disabled={busy || !draft.trim()} onClick={() => void save()}>
            {busy ? <Spinner size={14} /> : t("Rename")}
          </button>
          <button type="button" className="lol-btn-ghost lol-btn-sm h-[32px]" disabled={busy} onClick={() => setDraft(null)}>
            {t("Cancel")}
          </button>
        </>
      )}
    </div>
  );
}

/**
 * Match → the champion you played in it, on this account or another saved in Hexcore (the clips are the
 * computer's, not an account's); 0: none of yours was in it, or the client no longer has it. They never change.
 */
const played = new Map<string, number>();

function useClipChampions(clips: Highlight[] | null): (c: Highlight) => number {
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner", { keep: true });
  const [, setRead] = useState(0);
  const puuid = me?.puuid ?? "";
  const games = [...new Set((clips ?? []).flatMap((c) => clipOf(c.name)?.gameId ?? []))].join();
  useEffect(() => {
    if (!puuid || !games) return;
    let alive = true;
    void (async () => {
      const others = (await accounts.list().catch(() => [])).map((a) => a.puuid).filter((id) => id && id !== puuid);
      for (const id of games.split(",")) {
        const key = `${puuid}:${id}`;
        if (played.has(key)) continue;
        const detail = await lcu.get<MatchDetail>(`/lol-match-history/v1/games/${id}`).catch(() => null);
        if (!alive) return;
        const mine = [puuid, ...others].map((who) => onlyPlayer(detail, who)).find(Boolean);
        played.set(key, mine?.participants[0]?.championId ?? 0);
        setRead((n) => n + 1);
      }
    })();
    return () => {
      alive = false;
    };
  }, [puuid, games]);
  return (c) => played.get(`${puuid}:${clipOf(c.name)?.gameId}`) ?? 0;
}

function Highlights() {
  const rail = useId();
  const config = useLcuQuery<HighlightsConfig>(HIGHLIGHTS_CONFIG, { retry: false });
  // The client looks in the folder again only when asked to.
  const [scanned, setScanned] = useState(false);
  useEffect(() => {
    let alive = true;
    void lcu
      .post(HIGHLIGHTS)
      .catch(() => undefined)
      .then(() => alive && setScanned(true));
    return () => {
      alive = false;
    };
  }, []);
  const { data, error, refetch } = useLcuQuery<Highlight[]>(scanned ? HIGHLIGHTS : null, { refetchOn: [HIGHLIGHTS], retry: false });
  const [picked, setPicked] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<Highlight | null>(null);
  const [busy, setBusy] = useState(false);
  const clips = Array.isArray(data) ? data : null;
  const clip = clips?.find((c) => c.id === picked) ?? clips?.[0];
  const championOf = useClipChampions(clips);
  const champions = useChampions();

  async function remove(c: Highlight) {
    setBusy(true);
    try {
      await lcu.del(`${HIGHLIGHTS}/${c.id}`);
      await refetch();
      setDeleting(null);
    } catch (e) {
      notify.error(t("Could not delete the Highlight"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const show = (c: Highlight) => void lcu.post(`/lol-highlights/v1/file-browser/${c.id}`).catch(() => notify.error(t("The Highlight's file wasn't found"), c.filepath));

  if (error && !clips)
    return (
      <div className="p-8">
        <InlineError message={error} />
      </div>
    );
  if (!clips)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-[13px] text-grey-1">
        <Spinner size={28} />
        {t("Your Highlights are loading…")}
      </div>
    );
  if (!clip) return <Empty />;
  return (
    <div className="flex h-full">
      <ul className="-ml-px h-full w-[262px] shrink-0 overflow-y-auto pr-[6px] [scrollbar-gutter:stable]" aria-label={t("Highlights")}>
        {clips.map((c) => {
          const on = c.id === clip.id;
          const champion = championOf(c);
          const own = clipOf(c.name);
          // A clip still under its file name goes by its champion and number: the names differ only in their last digits.
          const label = own ? `${champions?.get(champion)?.name ?? t("Highlight##clip")} #${own.n}` : c.name;
          return (
            <li key={c.id} className="group/clip relative flex h-[53px] items-center gap-[6px] pl-[12px] pr-[6px] transition-colors hover:bg-[linear-gradient(90deg,transparent,rgba(211,184,65,.15)_2%,transparent_70%)]">
              {on && (
                <motion.span layoutDependency={0} layoutId={`clip-${rail}`} transition={{ duration: DURATION.size, ease: EASE }} className="pointer-events-none absolute inset-0 border-l-[5px] border-gold-4 bg-[linear-gradient(90deg,rgb(var(--gold-4)),transparent),linear-gradient(90deg,rgb(var(--gold-4)),transparent)] bg-[length:100%_1px] bg-[position:0_0,0_100%] bg-no-repeat" />
              )}
              <button type="button" aria-current={on || undefined} onClick={() => setPicked(c.id)} title={c.name} className={`relative flex h-full min-w-0 flex-1 items-center gap-[9px] text-left transition-colors ${on ? "text-gold-1" : "text-grey-1 group-hover/clip:text-gold-1"}`}>
                {champion > 0 && <RoundChampionIcon id={champion} size={30} ring={1} />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] leading-[17px]">{label}</span>
                  <span className="block truncate text-[11px] leading-[15px] tabular-nums text-grey-2">{new Date(c.mtimeMsUtc).toLocaleString(localeTag(), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                </span>
              </button>
              <span className="relative flex gap-[3px]">
                <ArtButton art="btn_highlights_folder" size={30} label={t("Show Highlight in its folder")} onClick={() => show(c)} />
                <ArtButton art="btn_highlights_delete" size={30} label={t("Delete this Highlight")} onClick={() => setDeleting(c)} />
              </span>
            </li>
          );
        })}
      </ul>
      <FadeSwitch id={String(clip.id)} className="min-w-0 flex-1">
        <Player clip={clip} />
        <img src={`${ART}/decoration_line.png`} alt="" draggable={false} className="mx-auto mb-[4px] mt-[6px] max-w-full" />
        <Name clip={clip} bad={config.data?.invalidHighlightNameCharacters ?? '<>:"/\\|?*'} onRenamed={refetch} />
        <p className="mt-[2px] text-center text-[12px] leading-[16px] text-grey-1">{new Date(clip.mtimeMsUtc).toLocaleDateString(localeTag(), { day: "2-digit", month: "2-digit", year: "numeric" })}</p>
      </FadeSwitch>
      <ConfirmDialog open={deleting !== null} title={t("Delete Highlight?")} confirmLabel={t("Delete")} danger busy={busy} onCancel={() => setDeleting(null)} onConfirm={() => deleting && void remove(deleting)}>
        <p className="break-words text-gold-1">{(deleting ?? clip).name}</p>
        <p className="mt-2">{t("Its file is deleted too. This can't be undone.")}</p>
      </ConfirmDialog>
    </div>
  );
}

export default function HighlightsPage() {
  return (
    <RequiresClient fallbackHeader={<PageHeader title={t("Highlights")} subtitle={t("The clips you recorded from replays.")} />}>
      {/* The client's panel: 130px below the window's top, 580 high. */}
      <div className="relative -mx-6 -my-5 h-[calc(100vh-118px)] min-h-[592px] px-[15px] pt-[12px]">
        <div className="h-[580px]">
          <Highlights />
        </div>
      </div>
    </RequiresClient>
  );
}
