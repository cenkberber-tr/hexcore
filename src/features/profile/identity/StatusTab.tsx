// The identity window's status: whether you are online, your message, and the rank and scores friends see
// in chat and on your hover card. Ours; everything here applies at once.
import { useEffect, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { Section } from "@/components/ui";
import { useConnection } from "@/stores/connection";
import type { ProfileSnapshot } from "@/stores/profileHistory";
import { t } from "@/i18n";
import { AVAILABILITY } from "./availability";
import { ChatRankPanel, HoverScoresPanel } from "./panels";

export function StatusTab({ live, onApply }: { live: ProfileSnapshot; onApply: (patch: Partial<ProfileSnapshot>) => void }) {
  // What is being typed, until the client has it.
  const [typed, setTyped] = useState<string | null>(null);
  const message = typed ?? live.statusMessage;
  const timer = useRef<number>();
  const send = useRef(() => undefined as void);
  send.current = () => {
    window.clearTimeout(timer.current);
    if (typed !== null && typed !== live.statusMessage) onApply({ statusMessage: typed });
  };
  useEffect(() => {
    if (typed !== null && typed === live.statusMessage) setTyped(null);
  }, [typed, live.statusMessage]);
  // The last words go too when the tab or the window closes on them.
  useEffect(() => () => send.current(), []);
  const type = (text: string) => {
    setTyped(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => send.current(), 650);
  };
  const flush = () => send.current();
  const clear = () => {
    window.clearTimeout(timer.current);
    setTyped("");
    onApply({ statusMessage: "" });
  };
  const epoch = useConnection((x) => x.epoch);
  const activeAvail = AVAILABILITY.find((a) => a.id === live.availability);

  return (
    <div className="flex flex-col gap-[24px]">
      <Section
        title={t("Availability")}
        actions={
          activeAvail && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-gold-2">
              <span className={`h-2 w-2 rounded-full ${activeAvail.color}`} />
              {t(activeAvail.label)}
            </span>
          )
        }
      >
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {AVAILABILITY.map((a) => {
            const selected = live.availability === a.id;
            return (
              <button
                key={a.id}
                type="button"
                className="lol-card flex items-center justify-between gap-1.5 px-2.5 py-2.5 text-left"
                data-selected={selected}
                onClick={() => onApply({ availability: a.id })}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${a.color} ${selected ? a.glow : ""}`} />
                  <span className={`truncate text-[12.5px] ${selected ? "font-medium text-gold-1" : "text-grey-1"}`}>{t(a.label)}</span>
                </span>
                {selected && <Check size={13} className="shrink-0 text-gold-2" />}
              </button>
            );
          })}
        </div>
      </Section>

      <Section
        title={t("Status message")}
        actions={
          <div className="flex items-center gap-3">
            <span className="text-[11px] tabular-nums text-grey-2">{t("{n} characters", { n: message.length })}</span>
            {message.length > 0 && (
              <button type="button" className="lol-btn-ghost lol-btn-sm" onClick={clear}>
                <X size={12} /> {t("Clear")}
              </button>
            )}
          </div>
        }
        bodyClassName="flex flex-col gap-2.5"
      >
        {/* No length limit: the client accepts long messages (479 characters tested). */}
        <textarea
          className="lol-input h-20 min-h-[72px] resize-y py-2.5 leading-relaxed"
          placeholder={t("What are you up to?")}
          value={message}
          onChange={(e) => type(e.target.value)}
          onBlur={flush}
        />
      </Section>

      {/* The client forgets these when it closes, so they start over with it. */}
      <ChatRankPanel key={`rank-${epoch}`} />
      <HoverScoresPanel key={`scores-${epoch}`} />
    </div>
  );
}
