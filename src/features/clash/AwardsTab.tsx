// Clash › Awards: the trophies, banners and team logos you own, as the client's Awards tab lists them.
import { useMemo, useState } from "react";
import { GameImage, Spinner, Tabs } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { bannerLevel, tournamentName, trophyTier } from "@/lib/clashArt";
import { t } from "@/i18n";
import { CLASH_ART, teamLogo, useLogoNames } from "./data";
import { Empty } from "./parts";

interface Owned { itemId?: number; uuid?: string; payload?: { theme?: string; bracket?: number | string; tier?: number | string; level?: number | string; colorId?: number } | null }
interface Art { theme: string; bracket?: number; level?: number; profileIcon?: string; inventoryIcon?: string }
interface Award { key: string; kind: "trophy" | "banner" | "logo"; name: string; detail: string; picture: string | null }
const own = (type: string) => `/lol-inventory/v2/inventory/${type}`;

export function AwardsTab() {
  const [kind, setKind] = useState<"all" | Award["kind"]>("all");
  const logoName = useLogoNames();
  const opts = { retry: false, keep: true } as const;
  const trophies = useLcuQuery<Owned[]>(own("TOURNAMENT_TROPHY"), opts);
  const banners = useLcuQuery<Owned[]>(own("TOURNAMENT_FLAG"), opts);
  const logos = useLcuQuery<Owned[]>(own("TOURNAMENT_LOGO"), opts);
  const trophyArt = useLcuQuery<{ Trophies?: Art[] }>("/lol-game-data/assets/v1/summoner-trophies.json", opts);
  const bannerArt = useLcuQuery<{ BannerFlags?: Art[] }>("/lol-game-data/assets/v1/summoner-banners.json", opts);
  const config = useLcuQuery<{ logos: { id: number; free: boolean }[] }>("/lol-clash/v1/iconconfig", opts);
  const all = useMemo(() => {
    const same = (a: string, b = "") => a.toLowerCase() === b.toLowerCase();
    const out: Award[] = [];
    for (const [i, o] of (trophies.data ?? []).entries()) {
      const p = o.payload;
      if (!p?.theme) continue;
      const bracket = Number(p.bracket ?? 0);
      out.push({ key: `t${i}`, kind: "trophy", name: tournamentName(p.theme), detail: [p.tier ? trophyTier(Number(p.tier)) : "", bracket ? t("{n}-team bracket", { n: bracket }) : ""].filter(Boolean).join(" · "), picture: lcuAssetUrl(trophyArt.data?.Trophies?.find((x) => same(x.theme, p.theme) && x.bracket === bracket)?.profileIcon) });
    }
    for (const [i, o] of (banners.data ?? []).entries()) {
      const p = o.payload;
      if (!p?.theme) continue;
      const level = Number(p.level ?? 0);
      out.push({ key: `b${i}`, kind: "banner", name: tournamentName(p.theme), detail: bannerLevel(p.theme, level), picture: lcuAssetUrl(bannerArt.data?.BannerFlags?.find((x) => same(x.theme, p.theme) && x.level === level)?.inventoryIcon) });
    }
    const ids = new Map<number, boolean>();
    for (const l of config.data?.logos ?? []) if (l.free) ids.set(l.id, true);
    for (const o of logos.data ?? []) if (o.itemId) ids.set(o.itemId, false);
    for (const [id, free] of ids) out.push({ key: `l${id}`, kind: "logo", name: logoName(id), detail: free ? t("Free for everyone") : t("Won in Clash"), picture: teamLogo(id, 1) });
    return out;
  }, [trophies.data, banners.data, logos.data, trophyArt.data, bannerArt.data, config.data, logoName]);
  const count = (k: Award["kind"]) => all.filter((a) => a.kind === k).length;
  const list = kind === "all" ? all : all.filter((a) => a.kind === kind);
  const loading = [trophies, banners, logos, config].some((q) => q.loading && !q.data);
  return (
    <div className="flex h-full flex-col">
      <h2 className="shrink-0 font-display text-[26px] font-bold uppercase leading-[32px] tracking-[0.05em] text-gold-1">{t("Awards##clash")}</h2>
      <Tabs className="mt-[14px] shrink-0" value={kind} onChange={setKind} tabs={[{ id: "all", label: `${t("All Awards")} (${all.length})` }, { id: "trophy", label: `${t("Trophies")} (${count("trophy")})` }, { id: "banner", label: `${t("Banners##clash")} (${count("banner")})` }, { id: "logo", label: `${t("Logos")} (${count("logo")})` }]} />
      <div className="min-h-0 flex-1 overflow-y-auto pt-[16px] [scrollbar-gutter:stable]">
        {loading ? <div className="flex h-full items-center justify-center"><Spinner size={30} /></div> : !list.length ? (
          <Empty art={`${CLASH_ART}/winners/no-results.png`} title={kind === "trophy" ? t("Trophies go to players who win their bracket.") : t("Banners are earned by playing in Clash.")} />
        ) : (
          <div className="grid grid-cols-6 gap-[10px]">
            {list.map((a) => (
              <div key={a.key} className="flex h-[176px] flex-col items-center border border-gold-5/50 bg-hex-black/50 px-[8px] pt-[12px] text-center">
                <GameImage src={a.picture} alt="" className="own-art h-[104px] w-[104px] object-contain" />
                <span className="mt-[8px] w-full truncate text-[13px] text-gold-1">{a.name}</span>
                <span className="w-full truncate text-[11px] text-grey-1">{a.detail}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
