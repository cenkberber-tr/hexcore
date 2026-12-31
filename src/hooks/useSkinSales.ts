// Tells when a starred skin you don't own is on sale (lib/skinSales): some time after the client is
// ready, then every few hours, never in champion select or a game. Runs in the UI that is on screen,
// so the notice and its line under the bell are where the player looks.
import { useEffect } from "react";
import { formatNumber } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import { percentOff, salesToLookAt, skinSales } from "@/lib/skinSales";
import type { CatalogItem, Sale } from "@/lib/store";
import { useConnection } from "@/stores/connection";
import { useFavorites } from "@/stores/favorites";
import { notify } from "@/stores/notifications";
import { useSettings } from "@/stores/settings";
import { useToldSales } from "@/stores/toldSales";
import { t } from "@/i18n";

/** The client is busy with its own start for a while. */
const FIRST_MS = 25_000;
const AGAIN_MS = 3 * 60 * 60_000;
/** A skin starred while its sale runs is told soon after. */
const STARRED_MS = 4_000;
const BUSY = ["ReadyCheck", "ChampSelect", "GameStart", "InProgress", "Reconnect"];
const BUSY_AGAIN_MS = 5 * 60_000;

/** Looks once; false when it wasn't the moment for it. */
export async function lookForSkinSales(current: () => boolean = () => true): Promise<boolean> {
  const starred = useFavorites.getState().skins;
  if (!starred.length) return true;
  const phase = await lcu.get<string>("/lol-gameflow/v1/gameflow-phase").catch(() => null);
  if (phase === null || BUSY.includes(phase)) return false;
  const sales = await lcu.get<Sale[]>("/lol-store/v1/catalog/sales");
  const fresh = salesToLookAt(starred, sales, useToldSales.getState().told, Date.now());
  if (!fresh.length) return true;
  // Megabytes the client has to put together: only when a starred skin is on sale.
  const found = skinSales(fresh, await lcu.get<CatalogItem[]>("/lol-catalog/v1/items/CHAMPION_SKIN"));
  // Closed, or another account, meanwhile.
  if (!current() || !found.length) return true;
  useToldSales.getState().add(found.map((s) => s.key));
  const line = (s: (typeof found)[number]) => t("{name}: {price} RP instead of {was} (-{n}%)", { name: s.name, price: formatNumber(s.price), was: formatNumber(s.was), n: percentOff(s) });
  notify.info(found.length > 1 ? t("{n} of your favorite skins are on sale", { n: found.length }) : t("A favorite skin is on sale"), found.map(line).join(" · "));
  return true;
}

export function useSkinSales(shown: boolean) {
  const connected = useConnection((s) => s.status.state === "connected");
  const epoch = useConnection((s) => s.epoch);
  const on = useSettings((s) => s.notifyOnSkinSale);
  const any = useFavorites((s) => s.skins.length > 0);
  useEffect(() => {
    if (!shown || !connected || !on || !any) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const look = (delay: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void lookForSkinSales(() => alive)
          .catch(() => false)
          .then((done) => alive && look(done ? AGAIN_MS : BUSY_AGAIN_MS));
      }, delay);
    };
    const since = Date.now();
    look(FIRST_MS);
    const off = useFavorites.subscribe((now, before) => {
      if (now.skins.length > before.skins.length) look(Math.max(STARRED_MS, since + FIRST_MS - Date.now()));
    });
    return () => {
      alive = false;
      clearTimeout(timer);
      off();
    };
  }, [shown, connected, epoch, on, any]);
}
