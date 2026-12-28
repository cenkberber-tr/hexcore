// "Team Identity": the team's tag, name, logo and its colour in one window, saved together. A logo your
// team can't use yet is greyed out and says why.
import { useEffect, useMemo, useState } from "react";
import { Lock } from "lucide-react";
import { Modal } from "@/components/Modal";
import { Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { NAME_MAX, nameProblem, TAG_LENGTH, tagProblem, type Roster } from "@/lib/clash";
import { t } from "@/i18n";
import { useClashSample, useLogoNames, type ClashRun } from "./data";
import { TeamLogo } from "./parts";

interface LogoConfig { id: number; free: boolean; vpReward: boolean; /** How many of the team must own it, by colour. */ colors: Record<string, number> }

export function IdentityDialog({ open, onClose, roster, run, busy }: { open: boolean; onClose: () => void; roster: Roster; run: ClashRun; busy: boolean }) {
  const [tag, setTag] = useState("");
  const [name, setName] = useState("");
  const [logo, setLogo] = useState(0);
  const [color, setColor] = useState(1);
  const sample = useClashSample((s) => !!s.sample);
  const { data } = useLcuQuery<{ logos: LogoConfig[] }>(open ? "/lol-clash/v1/iconconfig" : null, { retry: false, keep: true });
  const logoName = useLogoNames();
  const { shortName, name: named, iconId, iconColorId } = roster;
  // What the team has now, each time the window opens; not while it is being changed.
  useEffect(() => {
    if (!open) return;
    setTag(shortName);
    setName(named);
    setLogo(iconId);
    setColor(Math.max(1, iconColorId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const owned = useMemo(() => new Map((roster.availableLogos ?? []).map((l) => [l.logo, l.memberOwnedCount])), [roster.availableLogos]);
  const usable = (l: LogoConfig, c: number) => l.free || sample || (owned.get(l.id) ?? 0) >= (l.colors[c] ?? 99);
  // Those you can use first.
  const logos = useMemo(() => [...(data?.logos ?? [])].sort((a, b) => Number(b.free || owned.has(b.id)) - Number(a.free || owned.has(a.id)) || a.id - b.id), [data, owned]);
  const picked = logos.find((l) => l.id === logo);
  const tagBad = tagProblem(tag);
  const nameBad = nameProblem(name);
  const why = tagBad === "letters" ? t("The tag takes only the letters A to Z.") : tagBad ? t("The tag has {n} letters.", { n: TAG_LENGTH }) : nameBad === "characters" ? t("The name takes only letters, digits and spaces.") : nameBad ? t("The name has 3 to {n} characters.", { n: NAME_MAX }) : !logo ? t("Select a logo.") : picked && !usable(picked, color) ? t("Your team can't use this logo in this colour yet.") : "";
  const save = async () => {
    const done = await run("identity", t("Could not save the team"), `/roster/${roster.id}/change-all-details`, { name: name.trim(), shortName: tag.toUpperCase(), iconId: logo, iconColorId: color });
    if (done.ok) onClose();
  };
  return (
    <Modal open={open} onClose={onClose} dismissible={!busy} label={t("Team Identity")} className="w-[720px]">
      <form onSubmit={(e) => (e.preventDefault(), why || busy || void save())} className="px-[26px] pb-[20px] pt-[20px]">
        <h2 className="text-center font-display text-[20px] font-bold uppercase tracking-[0.05em] text-gold-1">{t("Team Identity")}</h2>
        <div className="mt-[16px] flex gap-[10px]">
          <input className="lol-input w-[90px] text-center font-bold uppercase" aria-label={t("TAG##clash")} placeholder={t("TAG##clash")} maxLength={TAG_LENGTH} value={tag} onChange={(e) => setTag(e.target.value)} />
          <input className="lol-input flex-1" aria-label={t("Team Name")} placeholder={t("Team Name")} maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="mt-[14px] flex h-[300px] gap-[18px]">
          <div className="grid min-w-0 flex-1 auto-rows-[68px] grid-cols-6 gap-[6px] overflow-y-auto pr-[6px] [scrollbar-gutter:stable]">
            {logos.map((l) => {
              const free = Object.keys(l.colors).some((c) => usable(l, Number(c)));
              return (
                <button key={l.id} type="button" aria-pressed={l.id === logo} onClick={() => (setLogo(l.id), setColor(1))} title={free ? undefined : l.vpReward ? t("Unlocked with Victory Points") : t("Someone in your team has to own this logo.")} className={`relative flex items-center justify-center border transition-colors duration-150 ${l.id === logo ? "border-gold-1 bg-gold-2/15" : "border-gold-5/50 hover:border-gold-3"}`}>
                  <span className={free ? "" : "opacity-30 grayscale"}><TeamLogo id={l.id} color={1} size={54} /></span>
                  {!free && <Lock size={13} className="absolute bottom-[5px] right-[5px] text-grey-1" />}
                </button>
              );
            })}
          </div>
          <div className="flex w-[190px] shrink-0 flex-col items-center justify-center border border-gold-5/50 bg-hex-black/50">
            <TeamLogo id={logo} color={color} size={130} />
            <div className="mt-[6px] h-[18px] font-display text-[14px] font-bold text-gold-1">{logo > 0 && logoName(logo)}</div>
            <div className="mt-[14px] flex gap-[6px]">
              {Object.keys(picked?.colors ?? {}).map(Number).map((c) => {
                const can = usable(picked!, c);
                return (
                  <button key={c} type="button" aria-pressed={c === color} aria-label={t("Colour {n}", { n: c })} disabled={!can} title={can ? undefined : t("{n} of your team have to own this logo for this colour.", { n: picked!.colors[c]! })} onClick={() => setColor(c)} className={`border p-[1px] transition-[border-color,opacity] duration-150 disabled:opacity-30 ${c === color ? "border-gold-1" : "border-gold-5/50 hover:border-gold-3"}`}>
                    <TeamLogo id={picked!.id} color={c} size={26} />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <p className="mt-[10px] h-[18px] text-center text-[12px] text-grey-1">{why}</p>
        <div className="mt-[8px] flex justify-center gap-[12px]">
          <button type="button" className="lol-btn-ghost" disabled={busy} onClick={onClose}>{t("Cancel")}</button>
          <button type="submit" className="lol-btn" disabled={busy || !!why}>{busy ? <Spinner size={14} /> : t("Save")}</button>
        </div>
      </form>
    </Modal>
  );
}
