// Live Grandmaster / Challenger LP cutoffs per server (Solo/Duo), read through the
// backend from replays.lol, which refreshes them through the day.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export interface ApexCutoff {
  grandmaster: number;
  challenger: number;
  /** When replays.lol last read them (ms). */
  fetchedAt: number;
}

const TTL_MS = 60 * 60_000;
let cache: { at: number; byPlatform: Map<string, ApexCutoff> } | null = null;
let inflight: Promise<Map<string, ApexCutoff>> | null = null;

/** Short region names and platform ids, as both appear in the app, to replays.lol's platform ids. */
const PLATFORM: Record<string, string> = {
  TR: "TR1",
  TR1: "TR1",
  EUW: "EUW1",
  EUW1: "EUW1",
  EUN: "EUN1",
  EUNE: "EUN1",
  EUN1: "EUN1",
  NA: "NA1",
  NA1: "NA1",
  KR: "KR",
  BR: "BR1",
  BR1: "BR1",
  LAN: "LA1",
  LA1: "LA1",
  LAS: "LA2",
  LA2: "LA2",
  OC: "OC1",
  OCE: "OC1",
  OC1: "OC1",
  JP: "JP1",
  JP1: "JP1",
  RU: "RU",
  RU1: "RU",
  ME: "ME1",
  ME1: "ME1",
  SG: "SG2",
  SG2: "SG2",
  PH: "PH2",
  PH2: "PH2",
  TH: "TH2",
  TH2: "TH2",
  TW: "TW2",
  TW2: "TW2",
  VN: "VN2",
  VN2: "VN2",
};

export function cutoffPlatform(region: string | undefined): string | undefined {
  return region ? PLATFORM[region.trim().toUpperCase()] : undefined;
}

export function parseCutoffData(raw: unknown): Map<string, ApexCutoff> {
  const out = new Map<string, ApexCutoff>();
  if (!Array.isArray(raw)) return out;
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const { region, challenger, grandmaster, timeFetched } = r as Record<string, unknown>;
    if (typeof region !== "string" || typeof challenger !== "number" || typeof grandmaster !== "number") continue;
    if (!(challenger > 0 && grandmaster > 0)) continue;
    out.set(region.toUpperCase(), { challenger, grandmaster, fetchedAt: typeof timeFetched === "number" ? timeFetched : 0 });
  }
  return out;
}

export async function fetchApexCutoffs(): Promise<Map<string, ApexCutoff>> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.byPlatform;
  inflight ??= invoke<unknown>("apex_cutoffs")
    .then((raw) => {
      const byPlatform = parseCutoffData(raw);
      if (byPlatform.size > 0) cache = { at: Date.now(), byPlatform };
      return byPlatform;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** The cutoffs of one server; undefined until loaded or when unavailable. */
export function useApexCutoff(region: string | undefined, enabled = true): ApexCutoff | undefined {
  const platform = cutoffPlatform(region);
  const [value, setValue] = useState<ApexCutoff | undefined>(() => (platform ? cache?.byPlatform.get(platform) : undefined));
  useEffect(() => {
    if (!platform || !enabled) return;
    let alive = true;
    void fetchApexCutoffs()
      .then((m) => {
        if (alive) setValue(m.get(platform));
      })
      .catch(() => {
        /* the card simply leaves the line out */
      });
    return () => {
      alive = false;
    };
  }, [platform, enabled]);
  return platform ? value : undefined;
}
