// Hexcore Panel › Automation › Profiles: the sets of automation settings, which one is in use, and the
// modes that call for one. The settings under it are always those of the one in use.
import { useState } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { Collapse } from "@/components/motion";
import { PremiumOnly } from "@/components/Premium";
import { ConfirmDialog } from "@/components/ui";
import { MODE_KINDS, MODE_LABEL, STANDARD } from "@/lib/automationRules";
import { useAutomationProfiles } from "@/stores/automationProfiles";
import { useFeature } from "@/stores/premium";
import { Card } from "../panel/ui";
import { t } from "@/i18n";

const MOST = 8;

function NameBox({ start, onDone, onCancel }: { start: string; onDone: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState(start);
  return (
    <form
      className="flex items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onDone(name);
      }}
    >
      <input autoFocus value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Escape" && onCancel()} placeholder={t("Profile name")} aria-label={t("Profile name")} className="lol-input h-8 w-[180px] px-2 text-[12px]" />
      <button type="submit" disabled={!name.trim()} aria-label={t("Save")} title={t("Save")} className="flex h-8 w-8 items-center justify-center border border-gold-4 text-gold-2 transition-colors enabled:hover:border-gold-2 enabled:hover:text-gold-1 disabled:opacity-40">
        <Check size={14} />
      </button>
      <button type="button" onClick={onCancel} aria-label={t("Cancel")} title={t("Cancel")} className="flex h-8 w-8 items-center justify-center border border-hex-line2 text-grey-1 transition-colors hover:text-gold-1">
        <X size={14} />
      </button>
    </form>
  );
}

export function AutomationProfiles() {
  const s = useAutomationProfiles();
  const usable = useFeature("automationProfiles");
  const [naming, setNaming] = useState<"new" | "rename" | null>(null);
  const [removing, setRemoving] = useState(false);
  const active = s.profiles.find((p) => p.id === s.active) ?? s.profiles[0]!;
  const nameOf = (p: typeof active) => (p.id === STANDARD ? t("Standard") : p.name);
  return (
    <PremiumOnly id="automationProfiles">
      <Card title={t("Profiles")} bodyClassName="px-[16px] py-[14px]">
        <div className="flex min-h-[32px] flex-wrap items-center gap-2">
          {s.profiles.map((p) => {
            const on = p.id === active.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setNaming(null);
                  s.use(p.id, true);
                }}
                className={`h-8 max-w-[180px] truncate border px-3 text-[12px] transition-colors duration-150 ${on ? "border-gold-2 bg-gold-6/60 text-gold-1" : "border-hex-line2 bg-hex-black/40 text-grey-1 hover:border-gold-4 hover:text-gold-1"}`}
              >
                {nameOf(p)}
              </button>
            );
          })}
          {naming === "new" ? (
            <NameBox
              start=""
              onCancel={() => setNaming(null)}
              onDone={(name) => {
                s.add(name);
                setNaming(null);
              }}
            />
          ) : (
            s.profiles.length < MOST && (
              <button type="button" onClick={() => setNaming("new")} className="flex h-8 items-center gap-1.5 border border-dashed border-gold-5 px-3 text-[12px] text-grey-1 transition-colors duration-150 hover:border-gold-3 hover:text-gold-1">
                <Plus size={13} /> {t("New profile")}
              </button>
            )
          )}
        </div>
        <Collapse open={usable && s.profiles.length > 1}>
          <div className="mt-3 flex min-h-[32px] items-center gap-3 border-t border-hex-line pt-3">
            {active.id === STANDARD ? (
              <p className="text-[12px] leading-[17px] text-grey-faint">{t("In use when no mode or account calls for another profile. Choose one above to say which modes it is for.")}</p>
            ) : (
              <>
                <span className="shrink-0 text-[12px] text-grey-muted">{t("Change to it in")}</span>
                <div className="flex">
                  {MODE_KINDS.map((m) => {
                    const on = active.modes.includes(m);
                    return (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={on}
                        onClick={() => s.setModes(active.id, on ? active.modes.filter((x) => x !== m) : [...active.modes, m])}
                        className={`relative -ml-px h-[28px] border px-3 text-[12px] transition-colors duration-150 first:ml-0 ${on ? "z-[1] border-gold-3 bg-gold-6/60 text-gold-1" : "border-hex-line2 text-grey-1 hover:text-gold-1"}`}
                      >
                        {t(MODE_LABEL[m])}
                      </button>
                    );
                  })}
                </div>
                <span className="flex-1" />
                {naming === "rename" ? (
                  <NameBox
                    start={active.name}
                    onCancel={() => setNaming(null)}
                    onDone={(name) => {
                      s.rename(active.id, name);
                      setNaming(null);
                    }}
                  />
                ) : (
                  <>
                    <button type="button" className="p-1 text-grey-2 transition-colors hover:text-gold-1" onClick={() => setNaming("rename")} aria-label={t("Rename")} title={t("Rename")}>
                      <Pencil size={14} />
                    </button>
                    <button type="button" className="p-1 text-grey-2 transition-colors hover:text-loss" onClick={() => setRemoving(true)} aria-label={t("Delete")} title={t("Delete")}>
                      <Trash2 size={14} />
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </Collapse>
        <Collapse open={s.profiles.length === 1 && naming !== "new"}>
          <p className="pt-2 text-[12px] leading-[17px] text-grey-faint">{t("A profile keeps its own version of everything below. A new one starts as a copy of what is set now.")}</p>
        </Collapse>
      </Card>
      <ConfirmDialog
        open={removing}
        title={t("Delete this profile?")}
        confirmLabel={t("Delete")}
        danger
        onCancel={() => setRemoving(false)}
        onConfirm={() => {
          setRemoving(false);
          s.remove(active.id);
        }}
      >
        {t("“{name}” and its automation settings are deleted. Standard is used from then on.", { name: nameOf(active) })}
      </ConfirmDialog>
    </PremiumOnly>
  );
}
