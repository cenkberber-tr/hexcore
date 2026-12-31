// Settings › In-game › Setting Profiles: keep the game's settings and keys under a name, put them on
// again on any account, or by itself for champions and modes (hooks/useGameProfiles.ts does that).
//
// Motion: a new profile opens into the list and a deleted one closes out of it.
import { useCallback, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { RoundChampionIcon } from "@/components/league";
import { DURATION, useTransition } from "@/components/motion";
import { ToolbarPopover } from "@/components/Popover";
import { Checkbox, ConfirmDialog, Spinner } from "@/components/ui";
import { ChampionPicker } from "@/features/item-sets/parts";
import { Group } from "@/features/panel/ui";
import { useChampions } from "@/hooks/useGameData";
import { useGameflow } from "@/hooks/useGameflow";
import { errorMessage } from "@/lib/format";
import { putOn, readValues } from "@/lib/gameProfileClient";
import { partsOf, PROFILE_MODES, PROFILE_PARTS, takeValues, type GameProfile, type ProfilePart } from "@/lib/gameProfiles";
import { isPlaying } from "@/lib/gamePhase";
import { MAX_PROFILES, useGameProfiles } from "@/stores/gameProfiles";
import { notify } from "@/stores/notifications";
import { localeTag, t } from "@/i18n";
import { Item } from "./parts";

const MAX_NAME = 30;

function NewProfile() {
  const { profiles, add } = useGameProfiles();
  const [name, setName] = useState("");
  const [parts, setParts] = useState<ProfilePart[]>(PROFILE_PARTS.map((p) => p.id));
  const [busy, setBusy] = useState(false);
  const full = profiles.length >= MAX_PROFILES;
  async function save() {
    const wanted = name.trim();
    if (!wanted || !parts.length || busy || full) return;
    if (profiles.some((p) => p.name.toLocaleLowerCase(localeTag()) === wanted.toLocaleLowerCase(localeTag()))) return notify.error(t("You already have a profile named {name}", { name: wanted }));
    setBusy(true);
    try {
      add({ name: wanted, at: Date.now(), champions: [], modes: [], ...takeValues(await readValues(), parts) });
      setName("");
      notify.success(t("Profile saved"), wanted);
    } catch (e) {
      notify.error(t("Could not save the profile"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Group title={t("Save your settings as they are now")} note={full ? t("You have {n} profiles, which is the most there can be.", { n: MAX_PROFILES }) : t("Set the game up as you like it, then save it here under a name. Screen mode and vertical sync are left out: they belong to the computer. If you made the game's settings files read-only, the game keeps those and may not take a profile over.")}>
      <div className="border border-hex-line bg-hex-panel/80 p-[16px]">
        <form
          className="flex gap-[10px]"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <input className="lol-input h-[34px] min-w-0 flex-1" value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} placeholder={t("Name, e.g. ADC or ARAM")} aria-label={t("Profile name")} spellCheck={false} />
          <button type="submit" className="lol-btn h-[34px] min-w-[110px]" disabled={!name.trim() || !parts.length || busy || full}>
            {busy ? <Spinner size={14} /> : t("Save")}
          </button>
        </form>
        <div className="mt-[12px] flex gap-[28px]">
          {PROFILE_PARTS.map((p) => (
            <span key={p.id} title={t(p.detail)}>
              <Checkbox checked={parts.includes(p.id)} onChange={(on) => setParts((v) => (on ? [...v, p.id] : v.filter((x) => x !== p.id)))} label={t(p.label)} />
            </span>
          ))}
        </div>
      </div>
    </Group>
  );
}

function IconButton({ label, disabled, danger, onClick, children }: { label: string; disabled?: boolean; danger?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick} className={`flex h-[30px] w-[30px] items-center justify-center border border-hex-line2 bg-hex-black/50 text-grey-1 transition-colors duration-150 disabled:opacity-50 ${danger ? "hover:border-loss hover:text-loss" : "hover:border-gold-3 hover:text-gold-1"}`}>
      {children}
    </button>
  );
}

function ProfileRow({ p, playing, onDelete }: { p: GameProfile; playing: boolean; onDelete: () => void }) {
  const change = useGameProfiles((s) => s.change);
  const champions = useChampions();
  const [busy, setBusy] = useState<"on" | "take" | null>(null);
  const [asking, setAsking] = useState(false);
  const [picking, setPicking] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const plus = useRef<HTMLButtonElement>(null);
  const closePicker = useCallback(() => setPicking(false), []);
  const parts = partsOf(p);
  const why = playing ? t("Not during champion select or a game.") : undefined;

  function rename() {
    const name = draft?.trim();
    if (name) change(p.id, { name });
    setDraft(null);
  }
  async function wear() {
    setBusy("on");
    try {
      if (await putOn(p)) notify.success(t("Your game now uses {name}", { name: p.name }));
      else notify.info(t("Your settings are already the same as {name}", { name: p.name }));
    } catch (e) {
      notify.error(t("The setting profile couldn't be put on"), errorMessage(e));
    } finally {
      setBusy(null);
    }
  }
  async function take() {
    setAsking(false);
    setBusy("take");
    try {
      change(p.id, { at: Date.now(), ...takeValues(await readValues(), parts) });
      notify.success(t("Profile updated"), p.name);
    } catch (e) {
      notify.error(t("Could not save the profile"), errorMessage(e));
    } finally {
      setBusy(null);
    }
  }
  const toggle = (id: number) => change(p.id, { champions: p.champions.includes(id) ? p.champions.filter((x) => x !== id) : [...p.champions, id] });

  return (
    <div className="border border-hex-line bg-hex-panel/80 px-[16px] py-[12px]">
      <div className="flex items-center gap-[8px]">
        <div className="min-w-0 flex-1">
          <input
            className="-ml-[7px] h-[26px] w-[300px] max-w-full truncate border border-transparent bg-transparent px-[6px] text-[14px] text-gold-1 outline-none transition-colors duration-150 hover:border-hex-line2 focus:border-gold-3"
            value={draft ?? p.name}
            maxLength={MAX_NAME}
            aria-label={t("Profile name")}
            title={t("Rename")}
            spellCheck={false}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={rename}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
          <div className="truncate text-[12px] leading-[17px] text-grey-muted">
            {PROFILE_PARTS.filter((x) => parts.includes(x.id)).map((x) => t(x.label)).join(", ")} · {new Date(p.at).toLocaleDateString(localeTag(), { day: "numeric", month: "long", year: "numeric" })}
          </div>
        </div>
        <button type="button" className="lol-btn-ghost lol-btn-sm h-[30px] min-w-[84px]" title={why} disabled={playing || busy !== null} onClick={() => void wear()}>
          {busy === "on" ? <Spinner size={12} /> : t("Put on")}
        </button>
        <IconButton label={t("Take over your settings as they are now")} disabled={busy !== null} onClick={() => setAsking(true)}>
          {busy === "take" ? <Spinner size={12} /> : <RefreshCw size={13} />}
        </IconButton>
        <IconButton label={t("Delete")} danger disabled={busy !== null} onClick={onDelete}>
          <Trash2 size={13} />
        </IconButton>
      </div>
      <div className="mt-[10px] flex min-h-[30px] flex-wrap items-center gap-x-[8px] gap-y-[6px] border-t border-hex-line pt-[10px] text-[12px] text-grey-1">
        <span className="mr-[4px]">{t("Put on by itself for:")}</span>
        {PROFILE_MODES.map((m) => {
          const on = p.modes.includes(m.id);
          return (
            <button key={m.id} type="button" aria-pressed={on} onClick={() => change(p.id, { modes: on ? p.modes.filter((x) => x !== m.id) : [...p.modes, m.id] })} className={`h-[28px] border px-[10px] transition-colors duration-150 ${on ? "border-gold-3 bg-gold-6/70 text-gold-1" : "border-hex-line2 bg-hex-black/40 text-grey-1 hover:text-gold-1"}`}>
              {t(m.label)}
            </button>
          );
        })}
        <span aria-hidden className="mx-[2px] h-[18px] w-px bg-hex-line2" />
        {p.champions.map((id) => (
          <button key={id} type="button" title={t("Remove {name}", { name: champions?.get(id)?.name ?? "" })} aria-label={t("Remove {name}", { name: champions?.get(id)?.name ?? "" })} onClick={() => toggle(id)} className="transition-opacity duration-150 hover:opacity-60">
            <RoundChampionIcon id={id} size={28} />
          </button>
        ))}
        <button ref={plus} type="button" title={t("Choose champions")} aria-label={t("Choose champions")} onClick={() => setPicking((o) => !o)} className="flex h-[28px] w-[28px] items-center justify-center rounded-full border border-gold-4 text-gold-2 transition-colors duration-150 hover:border-gold-2 hover:text-gold-1">
          <Plus size={14} />
        </button>
        <ToolbarPopover open={picking} anchorRef={plus} onClose={closePicker} className="w-[555px]">
          <ChampionPicker selected={p.champions} onToggle={toggle} onClear={() => change(p.id, { champions: [] })} />
        </ToolbarPopover>
      </div>
      <ConfirmDialog open={asking} title={t("Update {name}?", { name: p.name })} confirmLabel={t("Update")} onCancel={() => setAsking(false)} onConfirm={() => void take()}>
        {t("What the profile holds is replaced with your settings as they are now.")}
      </ConfirmDialog>
    </div>
  );
}

export function GameProfilesPage() {
  const { profiles, remove } = useGameProfiles();
  const { phase } = useGameflow();
  const [deleting, setDeleting] = useState<GameProfile | null>(null);
  const size = useTransition(DURATION.size);
  return (
    <Item id="gameProfiles" flush>
      <div className="flex flex-col gap-[24px]">
        <NewProfile />
        <Group
          title={t("Your profiles")}
          note={profiles.length > 0 ? t("A profile with champions or modes is put on in champion select once your champion is locked in, and your own settings come back after the game. A champion counts before a mode. Swiftplay has no champion select, so it is left out.") : undefined}
        >
          {profiles.length === 0 && <p className="border border-hex-line bg-hex-panel/80 px-[16px] py-[22px] text-center text-[12px] text-grey-1">{t("No profiles yet. They are kept in Hexcore, so you can use them on all of your accounts.")}</p>}
          <AnimatePresence initial={false}>
            {profiles.map((p) => (
              <motion.div key={p.id} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={size} className="overflow-hidden">
                <div className="pb-[10px]">
                  <ProfileRow p={p} playing={isPlaying(phase)} onDelete={() => setDeleting(p)} />
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </Group>
      </div>
      <ConfirmDialog
        open={deleting !== null}
        title={t("Delete {name}?", { name: deleting?.name ?? "" })}
        confirmLabel={t("Delete")}
        danger
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) remove(deleting.id);
          setDeleting(null);
        }}
      >
        {t("Your settings in the game stay as they are.")}
      </ConfirmDialog>
    </Item>
  );
}
