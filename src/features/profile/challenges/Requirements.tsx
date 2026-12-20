// The window a collecting challenge opens ("win with N champions"): every champion, skin or item
// it counts, the finished ones dimmed with a check. Ours: how many are done, and "Only missing".
import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { useLookup } from "@/components/Loadout";
import { Modal } from "@/components/Modal";
import { Checkbox, GameImage, Spinner } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { championIconUrl, lcuAssetUrl } from "@/lib/assets";
import { requirements, type CollectionChallenge } from "@/lib/challengeCollection";
import { useGameData } from "@/lib/gameData";
import { t } from "@/i18n";
import { useCollection } from "./parts";

const CHECK = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/svg/challenge-requirements-complete-check.svg";

function Grid({ c, onClose }: { c: CollectionChallenge; onClose: () => void }) {
  const { text } = useCollection();
  const [missing, setMissing] = useState(false);
  const champions = useChampions();
  const items = useLookup("items.json");
  const { data: skins } = useGameData<Record<string, { id: number; name: string; tilePath?: string; isBase?: boolean }>>(c.idListType === "CHAMPION_SKIN" ? "skins.json" : null);
  const wide = c.idListType === "CHAMPION_SKIN";

  const names = useMemo(() => {
    const m = new Map<number, string>();
    if (c.idListType === "CHAMPION") champions?.forEach((x, id) => m.set(id, x.name));
    else if (c.idListType === "ITEM") items?.forEach((x, id) => m.set(id, x.name));
    else for (const s of Object.values(skins ?? {})) if (!s.isBase || c.availableIds.includes(s.id)) m.set(s.id, s.name);
    return m;
  }, [c, champions, items, skins]);
  const list = useMemo(() => requirements(c, names), [c, names]);
  const picture = (id: number) => (c.idListType === "CHAMPION" ? championIconUrl(id) : lcuAssetUrl(wide ? skins?.[String(id)]?.tilePath : items?.get(id)?.iconPath));
  const done = list.filter((x) => x.done).length;
  const shown = missing ? list.filter((x) => !x.done) : list;

  return (
    <div className="flex h-[540px] w-[740px] flex-col items-center">
      <header className="flex h-[54px] w-[704px] shrink-0 items-center">
        <h2 className="client-caps truncate font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-[#f0e6d2]">{text(c).name}</h2>
        {list.length > 0 && <span className="ml-[12px] mt-[3px] shrink-0 text-[12px] tracking-[0.025em] text-[#a09b8c]">{t("{n} of {total} done", { n: done, total: list.length })}</span>}
        <span className="ml-auto mr-[18px] shrink-0">
          <Checkbox checked={missing} onChange={setMissing} label={t("Only missing")} />
        </span>
        <button type="button" onClick={onClose} aria-label={t("Close")} className="text-[#a09b8c] transition-colors hover:text-[#f0e6d2] active:text-[#5b5a56]">
          <X size={20} />
        </button>
      </header>
      <span aria-hidden className="mb-[8px] mt-[7px] h-px w-[704px] shrink-0 bg-[#1e2328]" />
      <div className="client-scroll min-h-0 w-[722px] flex-1 overflow-y-auto overflow-x-hidden pl-[14px] pt-[4px]" style={{ ["--top" as string]: "6px", ["--end" as string]: "24px" }}>
        {!names.size ? (
          <div className="flex h-full items-center justify-center">
            <Spinner size={24} />
          </div>
        ) : !shown.length ? (
          <p className="pt-[60px] text-center text-[13px] text-[#a09b8c]">{t("Nothing is missing.")}</p>
        ) : (
          <div className={`grid pb-[14px] ${wide ? "grid-cols-[repeat(4,174px)]" : "grid-cols-[repeat(7,98px)]"}`}>
            {shown.map((x) => (
              <div key={x.id} className={`relative flex flex-col items-center ${wide ? "h-[212px] w-[160px]" : "h-[122px] w-[80px]"} pt-[9px]`}>
                <span className={`relative block shrink-0 overflow-hidden border border-[#3c3c41] ${wide ? "h-[158px] w-[158px]" : "h-[78px] w-[78px]"}`}>
                  <GameImage src={picture(x.id)} alt="" className={wide ? "h-full w-full object-cover" : "absolute left-[-3px] top-[-3px] h-[84px] w-[84px] max-w-none"} />
                  {x.done && <span aria-hidden className="absolute inset-0 bg-black/60" />}
                </span>
                <span title={!wide && x.name.length > 25 ? x.name : undefined} className="mt-[5px] line-clamp-2 max-w-full text-center text-[12px] leading-[16px] tracking-[0.025em] text-[#a09b8c]">
                  {x.name}
                </span>
                {x.done && <img src={CHECK} alt={t("Done")} className="absolute -right-[10px] top-0 h-[20px] w-[20px]" />}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function Requirements({ challenge, onClose }: { challenge: CollectionChallenge | null; onClose: () => void }) {
  // Kept while it closes, so the window doesn't empty on its way out.
  const [last, setLast] = useState(challenge);
  if (challenge && challenge !== last) setLast(challenge);
  const c = challenge ?? last;
  return (
    <Modal open={!!challenge} onClose={onClose} label={t("Requirements")} className="w-auto">
      {c && <Grid key={c.id} c={c} onClose={onClose} />}
    </Modal>
  );
}
