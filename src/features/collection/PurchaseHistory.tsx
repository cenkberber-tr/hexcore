// The Store's purchase history, as the client's account page lists it: what was bought, when and for
// how much, and a Refund button where Riot still takes it back. A refund is asked first, with what
// comes back and what it costs, since it can't be undone.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@/components/Modal";
import { FadeSwitch } from "@/components/motion";
import { ConfirmDialog, GameImage, InlineError, Spinner } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { championIconUrl, lcuAssetUrl, profileIconUrl } from "@/lib/assets";
import { errorMessage, formatNumber } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { lcu } from "@/lib/lcu";
import type { LootCatalogItem } from "@/lib/store";
import { canRefund, currencyOf, refundError, refundPending, refundPurchase, refundState, storeHistory, typeOf, type StoreHistory, type StorePurchase } from "@/lib/storeHistory";
import { notify } from "@/stores/notifications";
import { localeTag, t } from "@/i18n";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const amountOf = (p: StorePurchase) => (typeof p.amountSpent === "number" ? formatNumber(p.amountSpent) : (p.amountSpent ?? ""));

interface Thing {
  name: string;
  image: string | null;
}
const KNOWN = new Set(["CHAMPION", "CHAMPION_SKIN", "SUMMONER_ICON", "WARD_SKIN", "EMOTE"]);

/** What each purchase is: the store's list has only its number. Names from the game's data, the rest from the store's catalogue. */
function useThings(rows: StorePurchase[] | null | undefined, open: boolean): (p: StorePurchase) => Thing | null {
  const has = (type: string) => open && !!rows?.some((p) => p.inventoryType === type);
  const champions = useChampions();
  const { data: skins } = useGameData<Record<string, { id: number; name: string; tilePath?: string; chromas?: { id: number; name: string; chromaPath?: string }[] }>>(has("CHAMPION_SKIN") ? "skins.json" : null);
  const { data: icons } = useGameData<{ id: number; title: string }[]>(has("SUMMONER_ICON") ? "summoner-icons.json" : null);
  const { data: wards } = useGameData<{ id: number; name: string; wardImagePath?: string }[]>(has("WARD_SKIN") ? "ward-skins.json" : null);
  const { data: emotes } = useGameData<{ id: number; name: string; inventoryIcon?: string }[]>(has("EMOTE") ? "summoner-emotes.json" : null);
  const others = [...new Set((rows ?? []).map((p) => p.inventoryType ?? "").filter((x) => x && !KNOWN.has(x)))].sort().join(",");
  const [catalog, setCatalog] = useState<LootCatalogItem[]>([]);
  useEffect(() => {
    if (!open || !others) return;
    let alive = true;
    lcu
      .get<LootCatalogItem[]>(`/lol-store/v1/catalog?inventoryType=${JSON.stringify(others.split(","))}`)
      .then((list) => alive && setCatalog(Array.isArray(list) ? list : []))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [open, others]);
  const map = useMemo(() => {
    const m = new Map<string, Thing>();
    for (const s of Object.values(skins ?? {})) {
      m.set(`CHAMPION_SKIN:${s.id}`, { name: s.name, image: lcuAssetUrl(s.tilePath) });
      for (const c of s.chromas ?? []) m.set(`CHAMPION_SKIN:${c.id}`, { name: c.name, image: lcuAssetUrl(c.chromaPath) });
    }
    for (const i of icons ?? []) m.set(`SUMMONER_ICON:${i.id}`, { name: i.title, image: profileIconUrl(i.id) });
    for (const w of wards ?? []) m.set(`WARD_SKIN:${w.id}`, { name: w.name, image: lcuAssetUrl(w.wardImagePath) });
    for (const e of emotes ?? []) m.set(`EMOTE:${e.id}`, { name: e.name, image: lcuAssetUrl(e.inventoryIcon) });
    const locale = localeTag().replace("-", "_");
    for (const c of catalog) {
      const name = c.localizations?.[locale]?.name ?? c.localizations?.en_US?.name;
      if (name) m.set(`${c.inventoryType}:${c.itemId}`, { name, image: null });
    }
    return m;
  }, [skins, icons, wards, emotes, catalog]);
  return (p) => {
    if (p.itemId === undefined) return null;
    if (p.inventoryType === "CHAMPION") {
      const c = champions?.get(p.itemId);
      return c ? { name: c.name, image: championIconUrl(p.itemId) } : null;
    }
    return map.get(`${p.inventoryType}:${p.itemId}`) ?? null;
  };
}

export function PurchaseHistory({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [data, setData] = useState<StoreHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asked, setAsked] = useState<StorePurchase | null>(null);
  const [busy, setBusy] = useState(false);
  // The question keeps its text while it closes.
  const last = useRef<StorePurchase | null>(null);
  if (asked) last.current = asked;
  const item = asked ?? last.current;

  const load = useCallback(async () => {
    const next = await storeHistory();
    setData(next);
    setError(null);
    return next;
  }, []);
  useEffect(() => {
    if (!open) return;
    setData(null);
    setError(null);
    load().catch((e) => setError(errorMessage(e)));
  }, [open, load]);

  // What was just bought can be given back a few minutes later: looked at again until then.
  const pending = open && !busy && !!data?.transactions?.some((p) => refundPending(p));
  useEffect(() => {
    if (!pending) return;
    const id = setInterval(() => void load().catch(() => undefined), 30_000);
    return () => clearInterval(id);
  }, [pending, load]);

  const thingOf = useThings(data?.transactions, open);
  /** Never nameless: what it is, and its number, where nothing knows its name. */
  const nameOf = (p: StorePurchase) => thingOf(p)?.name ?? `${typeOf(p)} #${p.itemId ?? "?"}`;
  const left = data?.refundCreditsRemaining ?? 0;
  async function refund(p: StorePurchase) {
    setBusy(true);
    try {
      await refundPurchase(p);
    } catch (e) {
      notify.error(t("Refund Failed"), refundError(errorMessage(e)));
      setBusy(false);
      setAsked(null);
      return;
    }
    // Some refunds are carried out a few seconds after they are taken.
    let done = false;
    for (let i = 0; i < 4 && !done; i++) {
      if (i > 0) await wait(2000);
      const now = await load().catch(() => null);
      const row = now?.transactions?.find((x) => x.transactionId === p.transactionId);
      done = !!now && (!row || !canRefund(row));
    }
    setBusy(false);
    setAsked(null);
    if (done) notify.success(t("Refunded"), nameOf(p));
    else notify.info(t("The refund is taking longer than usual."), t("Look here again in a few minutes."));
  }

  const rows = data?.transactions;
  return (
    <>
      <Modal open={open} onClose={onClose} dismissible={!busy} label={t("Purchase History")} className="w-[860px] max-w-[calc(100vw-32px)]">
        <div className="flex items-center border-b border-gold-5 px-[24px] py-[16px]">
          <h3 className="lol-title text-[18px]">{t("Purchase History")}</h3>
          {data && (
            <span className="ml-auto text-[12px] text-grey-1">
              {t("Refunds Remaining")}: <b className="text-[14px] text-gold-1">{left}</b>
            </span>
          )}
        </div>
        <FadeSwitch id={error ? "error" : data ? "list" : "wait"} className="h-[440px]">
          {error ? (
            <div className="p-[24px]">
              <InlineError message={error} />
            </div>
          ) : !data ? (
            <div className="flex h-full items-center justify-center">
              <Spinner size={26} />
            </div>
          ) : !rows?.length ? (
            <div className="flex h-full items-center justify-center text-[13px] text-grey-1">{t("No purchases to show.")}</div>
          ) : (
            <div className="h-full overflow-y-auto px-[24px] pb-[12px] [scrollbar-gutter:stable]">
              {rows.map((p) => {
                const currency = currencyOf(p);
                return (
                  <div key={p.transactionId} className="flex h-[58px] items-center gap-[14px] border-b border-hex-line text-[13px]">
                    <GameImage src={thingOf(p)?.image ?? null} alt="" className="h-[42px] w-[42px] shrink-0 object-cover" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-gold-1">
                        {nameOf(p)}
                        {(p.quantity ?? 1) > 1 && ` x${p.quantity}`}
                      </div>
                      <div className="truncate text-[12px] text-grey-2">{typeOf(p)}</div>
                    </div>
                    <span className="w-[140px] shrink-0 text-right tabular-nums text-grey-1">{currency === null ? t("Loot") : `${amountOf(p)} ${currency}`}</span>
                    <span className="w-[130px] shrink-0 text-right text-grey-1">{p.datePurchased}</span>
                    <span className="flex w-[140px] shrink-0 justify-end text-right text-[12px] text-grey-2">
                      {canRefund(p) ? (
                        <button type="button" className="lol-btn-ghost lol-btn-sm" onClick={() => setAsked(p)}>
                          {t("Refund")}
                        </button>
                      ) : (
                        refundState(p)
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </FadeSwitch>
        <div className="flex justify-center border-t border-gold-5 px-[24px] py-[14px]">
          <button type="button" className="lol-btn min-w-[130px]" disabled={busy} onClick={onClose}>
            {t("Close")}
          </button>
        </div>
      </Modal>
      <ConfirmDialog open={!!asked} title={t("Refund Item")} confirmLabel={t("Refund")} danger busy={busy} onCancel={() => setAsked(null)} onConfirm={() => asked && void refund(asked)}>
        {item && (
          <div className="space-y-2">
            <p>{t("Are you sure you want to refund {name}? You will receive {amount} {currency} back in your account. Refunds cannot be reversed.", { name: nameOf(item), amount: amountOf(item), currency: currencyOf(item) ?? "" })}</p>
            {item.requiresToken !== false && <p>{t("This uses 1 of your {n} remaining refunds.", { n: left })}</p>}
          </div>
        )}
      </ConfirmDialog>
    </>
  );
}
