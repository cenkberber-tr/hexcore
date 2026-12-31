// The banner column's pieces, drawn alike on Profile › Overview and in the identity window: the
// icon inside its border, and the banner's picture.
import { Crystal, crystalUrl, RankedCrest } from "@/components/league";
import { LEVEL_FRAME, lcuAssetUrl, levelFrameUrl, profileIconUrl } from "@/lib/assets";
import { useGameData } from "@/lib/gameData";
import { isRanked } from "@/lib/format";

/** The banner's body on its 580 x 1480 art: 393 wide from x 93, its tip 1399 down. */
export const BANNER_ART = { width: 580, height: 1480, body: 393, left: 93, tip: 1399 } as const;

interface RegaliaEntry {
  id: string;
  idSecondary: string;
  assetPath: string;
  localizedName?: string;
  regaliaType: string;
}

/** Banner pictures and names: 1 the plain one, 2 last season's rank, 3 and up an event's. */
export function useBannerCatalog() {
  const { data } = useGameData<RegaliaEntry[]>("regalia.json");
  const banners = data?.filter((r) => r.regaliaType === "kBanner");
  return {
    ready: !!data,
    picture: (id: string, tier?: string | null) => {
      const of = banners?.filter((r) => r.id === id);
      const entry = id === "2" ? of?.find((r) => r.idSecondary === (tier && tier !== "NONE" ? tier : "UNRANKED")) : of?.[0];
      return lcuAssetUrl(entry?.assetPath);
    },
    name: (id: string) => banners?.find((r) => r.id === id)?.localizedName,
  };
}

/** The client's banner crest box is 100px (its element's default size). */
const BOX = 100;
const ICON = 78;

/** The icon inside its border: the ranked crest, a level border, or a plain gold ring. */
export function CrestArt({ iconId, level, crest, tier, division, crystal, unfold }: { iconId: number; level: number; crest?: string; tier?: string; division?: string; crystal?: string; /** A ranked crest that has just come: see RankedCrest. */ unfold?: "wait" | "play" }) {
  const ranked = crest === "ranked" && isRanked(tier);
  const frame = crest === "prestige" ? levelFrameUrl(level) : null;
  const gem = crystalUrl(crystal);
  const icon = (
    <img
      src={profileIconUrl(iconId)}
      alt=""
      draggable={false}
      className={`h-full w-full rounded-full bg-hex-black transition-[filter] duration-200 group-hover:brightness-125 ${ranked || frame ? "" : "ring-2 ring-gold-3"}`}
    />
  );
  return (
    <>
      {ranked ? (
        <RankedCrest box={BOX} tier={tier!} division={division} crystal={crystal} crystalTop={58} unfold={unfold}>
          {icon}
        </RankedCrest>
      ) : (
        <div style={{ width: ICON, height: ICON }}>{icon}</div>
      )}
      {frame && <LevelBorder src={frame} hole={ICON * 1.04} centerX={BOX / 2} centerY={BOX / 2} />}
      {!ranked && gem && <Crystal src={gem} box={BOX} top={54} />}
    </>
  );
}

/** A level border placed by its round hole. */
export function LevelBorder({ src, hole, centerX, centerY }: { src: string; hole: number; centerX: number; centerY: number }) {
  const w = hole / LEVEL_FRAME.hole;
  return <img src={src} alt="" draggable={false} className="pointer-events-none absolute max-w-none" style={{ width: w, height: w, left: centerX - w / 2, top: centerY - w * LEVEL_FRAME.centerY }} />;
}
