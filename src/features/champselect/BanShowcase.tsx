// The client's ban showcase: once your own ban is in, your team's bans stand in the middle while
// the others choose; when every ban is in, the enemy's land one by one. Motion is in the CSS.
import { ClientImg } from "@/components/ui";
import { useEffect, type CSSProperties } from "react";
import { championIconUrl } from "@/lib/assets";
import { playSound } from "@/lib/sounds";
import type { ChampionSummary } from "@/lib/types";
import { t } from "@/i18n";
import { CS_ART } from "./art";
import { BAN_STEP_MS, type BanSlot, type DraftView } from "./model";
import "./banShowcase.css";

export function BanShowcase({ view, champs, sample }: { view: DraftView; champs: Map<number, ChampionSummary> | null; sample: boolean }) {
  const revealing = view.bansRevealed;
  const enemyBans = view.enemyBanSlots.length;
  // In a real draft the client plays these itself, at these times; the sample has no client under it.
  useEffect(() => {
    if (!sample || !revealing) return;
    const timers = [window.setTimeout(() => playSound("bansLocked"), 700)];
    for (let i = 0; i < enemyBans; i++) timers.push(window.setTimeout(() => playSound("enemyBan"), 830 + i * BAN_STEP_MS));
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [sample, revealing, enemyBans]);
  return (
    <div className={`ban-showcase font-display ${revealing ? "revealing" : ""}`}>
      <Team side="mine" label={t("Your Team's Bans")} bans={view.allyBanSlots} champs={champs} />
      <div className="waiting">
        {t("Waiting on enemy team")}
        <span aria-hidden className="glow">{t("Waiting on enemy team")}</span>
      </div>
      {revealing && (
        <>
          <div className="announce">
            <span className="text">
              {t("Bans locked in")}
              <span aria-hidden className="glow">{t("Bans locked in")}</span>
            </span>
          </div>
          <Team side="theirs" label={t("Enemy Team's Bans")} bans={view.enemyBanSlots} champs={champs} />
        </>
      )}
    </div>
  );
}

function Team({ side, label, bans, champs }: { side: "mine" | "theirs"; label: string; bans: BanSlot[]; champs: Map<number, ChampionSummary> | null }) {
  return (
    <div className={`ban-team ${side}`}>
      <div className="label">
        {label}
        <span aria-hidden className="glow">{label}</span>
      </div>
      <div className="list">
        {bans.map((b, i) => {
          const on = b.championId > 0;
          return (
            <div key={b.id} className={`ban ${on ? "selected" : ""} ${on && b.completed ? "locked" : ""}`} style={{ "--n": i } as CSSProperties}>
              <div className="shake">
                <span aria-hidden className="flash" />
                <span aria-hidden className="edge" />
                <span className="thumb">
                  <img src={CS_ART.showcaseBan} alt="" className="empty" />
                  {on && <ClientImg key={b.championId} src={championIconUrl(b.championId)} alt="" className={`art ${b.completed ? "" : "hover"}`} />}
                </span>
                {on && <span aria-hidden className="mark" style={{ backgroundImage: `url(${b.completed ? CS_ART.showcaseBan : CS_ART.showcaseBanRed})` }} />}
              </div>
              <div className="name font-body">{on ? champs?.get(b.championId)?.name : ""}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
