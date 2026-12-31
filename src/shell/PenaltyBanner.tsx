// The red box on top of the social panel while a penalty is in force, as in the client
// (rcp-fe-lol-social lol-social-restriction-banner): "Active Penalties" and a pill for each kind with
// the games or the time left. A click opens Behavior Standing. Sizes, colours and texts are the client's.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Collapse } from "@/components/motion";
import { HoverTip } from "@/components/HoverTip";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { penaltyPills, spanParts, spanUnit, type PenaltyPill, type RestrictionView } from "@/lib/behaviorStanding";
import { useConnection } from "@/stores/connection";
import { useHonorPanel } from "@/stores/honorPanel";
import { t } from "@/i18n";

const ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-social/global/default";
const VIEW = "/lol-summoner-profiles/v1/get-restriction-view";
const GAP = 3;

const unitText = ({ unit, n }: { unit: "d" | "h" | "m"; n: number }) => (unit === "d" ? t("{n}D", { n }) : unit === "h" ? t("{n}H", { n }) : t("{n}M", { n }));
const label = (p: PenaltyPill) => (p.needs ? t("Low Honor") : p.left > 0 ? unitText(spanUnit(p.left)) : p.games > 0 ? t("{games}G", { games: p.games }) : "");
const detail = (p: PenaltyPill) =>
  p.left > 0 ? t("{time} remaining", { time: spanParts(p.left).map(unitText).join(" ") }) : p.games > 0 ? t("{games} games remaining", { games: p.games }) : p.needs ? t("Honor {level} required", { level: p.needs }) : "";

export function PenaltyBanner() {
  const connected = useConnection((s) => s.status.state === "connected");
  const sample = useHonorPanel((s) => s.sample);
  const { data } = useLcuQuery<RestrictionView>(connected && !sample ? VIEW : null, { refetchOn: [VIEW], retry: false });
  const held = sample?.restrictions ?? (connected ? data?.restrictions : undefined);
  const [now, setNow] = useState(Date.now);
  const any = !!held?.length;
  useEffect(() => {
    setNow(Date.now());
    if (!any) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [any, held]);
  const pills = penaltyPills(held ?? [], now);
  // What it showed stays while it closes.
  const last = useRef(pills);
  if (pills.length) last.current = pills;
  return (
    <Collapse open={pills.length > 0}>
      <button
        type="button"
        onClick={() => useHonorPanel.setState({ open: true })}
        className="own-art group relative block w-full bg-[length:100%_100%] bg-center bg-no-repeat px-[9px] pb-[9px] pt-[5px] text-left"
        style={{ backgroundImage: `url(${ART}/social-restriction-bg.png)` }}
      >
        <span aria-hidden className="absolute inset-0 border-2 border-[#a62c2c] bg-[#931717] opacity-0 transition-opacity duration-[250ms] ease-in group-hover:opacity-100" />
        <span className="client-caps relative mb-[5px] block font-display text-[12px] font-bold leading-[16px] tracking-[0.075em] text-[#ccc4b3]">{t("Active Penalties")}</span>
        <Pills pills={pills.length ? pills : last.current} />
      </button>
    </Collapse>
  );
}

/** One line of them; those that don't fit are counted at its end, as in the client. */
function Pills({ pills }: { pills: PenaltyPill[] }) {
  const row = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState(pills.length);
  const texts = pills.map((p) => p.icon + label(p)).join();
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const measure = () => {
      const widths = [...el.querySelectorAll<HTMLElement>("[data-pill]")].map((x) => x.offsetWidth);
      const more = el.querySelector<HTMLElement>("[data-more]")?.offsetWidth ?? 0;
      let used = 7;
      let n = 0;
      for (; n < widths.length; n++) {
        const next = used + GAP + widths[n]!;
        if (next + (n < widths.length - 1 ? GAP + more : 0) > el.clientWidth) break;
        used = next;
      }
      setFit(n);
    };
    measure();
    // The letters are wider once the font is in.
    const seen = new ResizeObserver(measure);
    el.querySelectorAll("[data-pill]").forEach((x) => seen.observe(x));
    return () => seen.disconnect();
  }, [texts]);
  const pill = "inline-flex shrink-0 items-center gap-[2px] whitespace-nowrap rounded-full bg-[#ff4545] px-[6px] h-[16px] text-[12px] font-bold leading-[16px] tracking-[0.025em] text-[#fdfdfd]";
  // The ones left out keep their width to be measured, out of sight at the end of the line. Cut off only
  // sideways: a pill that stands a pixel higher in the client's browser lost its top (the maintainer saw it).
  return (
    <span ref={row} className="relative flex h-[16px] items-center [overflow-x:clip]" style={{ gap: GAP }}>
      <img src={`${ART}/penalty-chevron.svg`} alt="" className="h-[11px] w-[7px] shrink-0 object-contain" />
      {pills.map((p, i) => (
        <HoverTip key={p.icon} side="top" className={`!flex h-[16px] ${i < fit ? "shrink-0" : "pointer-events-none invisible absolute"}`} tip={<PillTip p={p} />}>
          <span data-pill className={pill}>
            <img src={`${ART}/${p.icon}-icon.svg`} alt={t(p.title)} className="h-[12px] w-[12px] object-contain" />
            {label(p)}
          </span>
        </HoverTip>
      ))}
      <span data-more className={`${pill} ${fit < pills.length ? "" : "invisible absolute"}`}>
        +{Math.max(1, pills.length - fit)}
      </span>
    </span>
  );
}

function PillTip({ p }: { p: PenaltyPill }) {
  const more = detail(p);
  return (
    <div className="whitespace-nowrap p-[12px] text-left text-[12px] leading-[16px] text-grey-1">
      <div className="font-display text-[14px] font-bold leading-[18px] text-gold-1">{t(p.title)}</div>
      {more && <div className="mt-[4px]">{more}</div>}
    </div>
  );
}
