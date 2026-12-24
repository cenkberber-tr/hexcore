// What a chest can hold: what always comes, what may come and how often, and which rows are one
// draw ("one of these") or come together. The numbers are Riot's own (/lol-loot/v1/loot-odds).
import { useEffect, useState } from "react";
import { Modal } from "@/components/Modal";
import { Spinner } from "@/components/ui";
import { chancePercent, contentsOf, type ContentRow, type LootOdds } from "@/lib/lootRules";
import { localeTag, t } from "@/i18n";
import { lootApi } from "./api";

const percent = (chance: number) => {
  const n = chancePercent(chance).toLocaleString(localeTag(), { maximumFractionDigits: 3 });
  return localeTag() === "tr-TR" ? `%${n}` : `${n}%`;
};

function Row({ row, depth }: { row: ContentRow; depth: number }) {
  return (
    <li>
      <div className={`flex items-baseline justify-between gap-[16px] py-[5px] ${depth ? "text-[12px] text-[#a09b8c]" : "text-[13px] font-bold text-gold-1"}`}>
        <span className="min-w-0">
          {row.quantity > 1 && <span className="mr-[5px] tabular-nums text-gold-2">{row.quantity}×</span>}
          {row.label}
        </span>
        {row.chance < 1 && <span className="shrink-0 tabular-nums text-gold-2">{percent(row.chance)}</span>}
      </div>
      {row.children.length > 0 && (
        <div className="mb-[6px] ml-[2px] border-l border-gold-5 pl-[12px]">
          {row.children.length > 1 && <div className="pt-[2px] text-[11px] italic text-[#5b5a56]">{row.pick === "one" ? t("Contains one of:") : t("All of these together:")}</div>}
          <ul>
            {row.children.map((c, n) => (
              <Row key={n} row={c} depth={depth + 1} />
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

export function ContentsDialog({ recipeName, name, open, onClose }: { recipeName: string; name: string; open: boolean; onClose: () => void }) {
  const [odds, setOdds] = useState<LootOdds | "failed" | null>(null);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setOdds(null);
    lootApi()
      .odds(recipeName)
      .then((o) => alive && setOdds(o))
      .catch(() => alive && setOdds("failed"));
    return () => {
      alive = false;
    };
  }, [open, recipeName]);
  const list = odds && odds !== "failed" ? contentsOf(odds) : null;
  const part = (title: string, rows: ContentRow[]) =>
    rows.length > 0 && (
      <section className="mb-[14px]">
        <h3 className="border-b border-gold-4 pb-[5px] font-display text-[13px] font-bold uppercase tracking-[0.05em] text-[#a09b8c]">{title}</h3>
        <ul className="mt-[4px] divide-y divide-[#1e2328]">
          {rows.map((r, n) => (
            <Row key={n} row={r} depth={0} />
          ))}
        </ul>
      </section>
    );
  return (
    <Modal open={open} onClose={onClose} label={t("Drop rates")} className="w-[520px]">
      <div className="px-[28px] pb-[18px] pt-[22px]">
        <h2 className="font-display text-[20px] font-bold uppercase tracking-[0.05em] text-gold-1">{name || t("Drop rates")}</h2>
        {/* One height for every chest, so the dialog doesn't grow when the numbers arrive. */}
        <div className="mt-[14px] h-[400px] overflow-y-auto pr-[12px] [scrollbar-gutter:stable]">
          {odds === null && (
            <div className="flex h-full items-center justify-center">
              <Spinner size={22} />
            </div>
          )}
          {odds === "failed" && <p className="text-[13px] text-[#a09b8c]">{t("The client has no drop rates for this one.")}</p>}
          {list && (
            <>
              {part(t("Always contains"), list.always)}
              {part(t("May also contain"), list.maybe)}
              {odds !== "failed" && odds?.hasPityRules && <p className="text-[12px] leading-[16px] text-[#5b5a56]">{t("Some rewards are guaranteed after enough openings without them.")}</p>}
            </>
          )}
        </div>
        <div className="mt-[16px] flex justify-end">
          <button type="button" className="lol-btn" onClick={onClose}>
            {t("Close")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
