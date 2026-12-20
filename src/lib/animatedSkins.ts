// Skins whose splash moves (Ultimate and Exalted ones, and the last stages of Risen Legend and other
// staged skins), from the game's own data. A stage of a skin has an id, a name and pictures of its
// own, but the client's list of skins leaves most stages out.
import { useMemo } from "react";
import { useGameData } from "./gameData";
import { lcuAssetUrl, skinSplashUrl } from "./assets";

interface Moving {
  id: number;
  name: string;
  splashVideoPath?: string | null;
  splashPath?: string;
  tilePath?: string;
}

export interface SkinData extends Moving {
  questSkinInfo?: { tiers?: Moving[] } | null;
}

export interface AnimatedSkin {
  id: number;
  name: string;
  /** The skin it belongs to: itself, or the one it is a stage of. */
  skinId: number;
  video: string;
  splash: string;
  tilePath: string;
}

export function animatedSkins(skins: Record<string, SkinData>): Map<number, AnimatedSkin> {
  const out = new Map<number, AnimatedSkin>();
  for (const skin of Object.values(skins)) {
    for (const s of [skin, ...(skin.questSkinInfo?.tiers ?? [])]) {
      const video = lcuAssetUrl(s.splashVideoPath);
      if (!video || out.has(s.id)) continue;
      out.set(s.id, { id: s.id, name: s.name, skinId: skin.id, video, splash: lcuAssetUrl(s.splashPath) ?? skinSplashUrl(s.id), tilePath: s.tilePath ?? "" });
    }
  }
  return out;
}

/** By skin id; empty while loading, and while `on` is false. */
export function useAnimatedSkins(on = true): Map<number, AnimatedSkin> {
  const { data } = useGameData<Record<string, SkinData>>(on ? "skins.json" : null);
  return useMemo(() => (data ? animatedSkins(data) : new Map<number, AnimatedSkin>()), [data]);
}
