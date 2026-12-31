// The identity window's banners: the plain one, last season's rank and the event banners.
import { useMemo, useState } from "react";
import { Checkbox, GameImage, Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { challengeArtUrl } from "@/lib/assets";
import { formatRank } from "@/lib/format";
import { BANNER_PAST_RANK, BANNER_PLAIN, eventBanners, type BannerEntry } from "@/lib/identity";
import type { RegionLocale } from "@/lib/types";
import { useSessionState } from "@/stores/sessionState";
import { t } from "@/i18n";
import { BANNER_ART, useBannerCatalog } from "./art";
import { cardLook } from "./BordersTab";
import { Controls, EmptySearch, isNew, List, matches, Pip, SearchBox, useOnLeave } from "./parts";
import { BannerFlagPanel, ReloadNotice } from "./panels";

interface Tile {
  id: string;
  name: string;
  detail: string;
  picture: string | null;
  owned: boolean;
  /** Last season had no rank: the client shows a lock in the banner's place. */
  empty?: boolean;
  acquired: number;
}

export function BannersTab({ all, pastRank, value, seen: [seen, markSeen], onPick }: { all: Record<string, BannerEntry> | undefined; pastRank: string | null; value: string; seen: [number | null, () => void]; onPick: (id: string) => void }) {
  const catalog = useBannerCatalog();
  const { data: locale } = useLcuQuery<RegionLocale>("/riotclient/region-locale");
  const [query, setQuery] = useState("");
  const [unowned, setUnowned] = useSessionState("identity.banners.unowned", true);
  const events = useMemo(() => eventBanners(all, locale?.region), [all, locale]);
  useOnLeave(markSeen);
  const tiles: Tile[] = [
    { id: BANNER_PLAIN, name: t("Basic"), detail: "", picture: catalog.picture(BANNER_PLAIN), owned: true, acquired: 0 },
    { id: BANNER_PAST_RANK, name: t("Past Rank"), detail: pastRank ? formatRank(pastRank, "NA") : t("Locked until next season"), picture: catalog.picture(BANNER_PAST_RANK, pastRank), owned: !!pastRank, empty: !pastRank, acquired: 0 },
    ...events.filter((b) => b.owned || unowned).map((b) => ({ id: b.id, name: catalog.name(b.id) || b.name, detail: b.description, picture: catalog.picture(b.id), owned: b.owned, acquired: b.acquired })),
  ].filter((b) => matches(query, b.name, b.detail));
  const scale = 137 / BANNER_ART.body;

  return (
    <>
      <Controls>
        <SearchBox value={query} onChange={setQuery} />
        <Checkbox checked={unowned} onChange={setUnowned} label={t("Show unowned")} />
      </Controls>
      <List>
        {!all || !catalog.ready ? (
          <div className="flex h-40 items-center justify-center">
            <Spinner />
          </div>
        ) : !tiles.length ? (
          <EmptySearch onClear={() => setQuery("")} />
        ) : (
          <div className="flex flex-wrap gap-[16px] pb-[16px]">
            {tiles.map((b) => {
              const on = b.id === value;
              return (
                <button
                  key={b.id}
                  type="button"
                  disabled={!b.owned}
                  data-sound="identitySelect"
                  aria-pressed={on}
                  title={b.owned ? "" : t("Not owned")}
                  onClick={() => !on && onPick(b.id)}
                  className={`relative block h-[246px] w-[148px] shrink-0 border border-solid text-center ${cardLook(on, !b.owned)}`}
                >
                  <span className="absolute left-[4.5px] top-[1px] block h-[185px] w-[137px] overflow-hidden">
                    {b.empty ? (
                      <img src={challengeArtUrl("banner-skin-past-ranked-locked.svg")} alt="" draggable={false} className="mx-auto h-[165px] w-[109px]" />
                    ) : (
                      <span
                        className={`absolute block ${b.owned ? "" : "opacity-65 brightness-50"}`}
                        style={{ width: BANNER_ART.width * scale, height: BANNER_ART.height * scale, left: -BANNER_ART.left * scale, top: 173 - BANNER_ART.tip * scale }}
                      >
                        <GameImage src={b.picture} alt="" className="h-full w-full max-w-none" />
                      </span>
                    )}
                  </span>
                  {!b.owned && !b.empty && <img src={challengeArtUrl("banner-skin-locked.svg")} alt="" draggable={false} className="absolute left-[62px] top-[60px] w-[22px]" />}
                  <span className="absolute inset-x-[2px] top-[196px] flex flex-col items-center font-body">
                    <span className={`line-clamp-2 text-[14px] leading-[16px] tracking-[0.04em] ${b.empty ? "text-grey-1" : "text-[#ccc4b3]"}`}>{b.name}</span>
                    {b.detail && <span className={`mt-[4px] line-clamp-1 max-w-[132px] text-[12px] leading-[16px] tracking-[0.05em] ${on ? "text-grey-1" : "text-grey-2"}`}>{b.detail}</span>}
                  </span>
                  {isNew(b.acquired, seen) && <Pip className="right-[10px] top-[10px]" />}
                </button>
              );
            })}
          </div>
        )}
        <div className="flex flex-col gap-[16px] pb-[16px] pr-[20px]">
          <BannerFlagPanel />
          <ReloadNotice />
        </div>
      </List>
    </>
  );
}
