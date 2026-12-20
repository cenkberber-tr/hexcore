// The client's player search on the profile pages: "Player name # Tag" at the
// right end of the sub-tab row, with the gear next to it. A found player opens
// in Profile › Overview (same region, through the client); the × returns to
// your own profile. Typing "Name#TAG" in the name field fills both fields, and
// names complete as in Player Lookup (RiotIdInput), sharing its recent searches.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Hash, Settings, X } from "lucide-react";
import { Spinner } from "@/components/ui";
import { DURATION, useTransition } from "@/components/motion";
import { SuggestionMenu, useRiotIdSuggestions } from "@/features/lookup/RiotIdInput";
import type { SearchedPlayer } from "@/features/profile/ProfileOverview";
import { errorMessage } from "@/lib/format";
import { lcu, LcuError } from "@/lib/lcu";
import { recordSeenPlayers } from "@/lib/seenPlayers";
import { useRecent } from "@/stores/lookupRecent";
import { useNav } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { setSessionValue } from "@/stores/sessionState";
import { t } from "@/i18n";

/** The rest of the highlighted suggestion, in grey behind the typed text. */
function Hint({ typed, rest, className }: { typed: string; rest: string; className: string }) {
  if (!rest) return null;
  return (
    <span aria-hidden className={`pointer-events-none absolute inset-y-0 right-0 flex items-center overflow-hidden whitespace-pre text-[13px] ${className}`}>
      <span className="invisible">{typed}</span>
      <span className="text-grey-2">{rest}</span>
    </span>
  );
}

export function ProfileSearch() {
  const searched = useNav((s) => (s.page === "profile" ? (s.view.player as SearchedPlayer | undefined) : undefined));
  const [name, setName] = useState("");
  const [tag, setTag] = useState("");
  const [busy, setBusy] = useState(false);
  const tagRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const { items: recent, add } = useRecent();
  const [onTag, setOnTag] = useState(false);
  const list = useRiotIdSuggestions({
    value: tag || (onTag && name.trim()) ? `${name}#${tag}` : name,
    recent,
    onlyMine: true,
    onPick: (id) => {
      const [n = "", g = ""] = id.split("#");
      setName(n);
      setTag(g);
      void search(n, g);
    },
  });
  const { setOpen } = list;
  // The grey rest of the name shows in the name field, the rest of the tag in the tag field.
  const hash = list.hint.indexOf("#");
  const nameHint = tag || onTag ? "" : hash < 0 ? list.hint : list.hint.slice(0, hash);
  const tagHint = tag || onTag ? list.hint : hash < 0 ? "" : list.hint.slice(hash + 1);
  const fade = useTransition(DURATION.micro);

  // Show who is on screen; empty again when back on your own profile.
  useEffect(() => {
    const [n = "", g = ""] = searched?.riotId.split("#") ?? [];
    setName(n);
    setTag(g);
  }, [searched]);

  function onName(v: string) {
    setOpen(true);
    const i = v.indexOf("#");
    if (i < 0) return setName(v);
    setName(v.slice(0, i));
    setTag(v.slice(i + 1).replace(/#/g, ""));
    tagRef.current?.focus();
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void search(name, tag);
  }

  async function search(typedName: string, typedTag: string) {
    const gameName = typedName.trim();
    const tagLine = typedTag.trim();
    if (!gameName || busy) return;
    if (!tagLine) {
      tagRef.current?.focus();
      return;
    }
    setOpen(false);
    setBusy(true);
    try {
      const found = await lcu.get<{ puuid: string; alias?: { gameName?: string; tagLine?: string } }>(
        `/lol-summoner/v1/alias/lookup?gameName=${encodeURIComponent(gameName)}&tagLine=${encodeURIComponent(tagLine)}`,
      );
      const me = await lcu.get<{ puuid: string }>("/lol-summoner/v1/current-summoner").catch(() => null);
      // The name as the player writes it, not as it was typed.
      const riotId = `${found.alias?.gameName || gameName}#${found.alias?.tagLine || tagLine}`;
      if (found.puuid !== me?.puuid) {
        add(riotId, { puuid: found.puuid });
        recordSeenPlayers([{ id: riotId, puuid: found.puuid }]);
      }
      const nav = useNav.getState();
      if (nav.page !== "profile") nav.go("profile");
      useNav.getState().setView("player", found.puuid === me?.puuid ? undefined : ({ puuid: found.puuid, riotId } satisfies SearchedPlayer));
    } catch (err) {
      if (err instanceof LcuError && err.status === 404) notify.error(t("Player not found"), `${gameName}#${tagLine}`);
      else notify.error(t("Search failed"), errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const clear = () => {
    setName("");
    setTag("");
    useNav.getState().setView("player", undefined);
  };

  return (
    // As in the client: 12px under the top bar, the box reaching a little below the tab row.
    <div className="ml-auto mt-[10px] flex items-center gap-[7px] self-start">
      <form ref={formRef} onSubmit={submit} onKeyDown={list.onKeyDown} className="flex h-[31px] w-[240px] items-center border border-[#785a28] bg-[#010a13]/90 transition-colors focus-within:border-gold-3">
        <div className="relative h-full min-w-0 flex-1">
          <input
            value={name}
            onChange={(e) => onName(e.target.value)}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            placeholder={t("Player Name")}
            aria-label={t("Player Name")}
            spellCheck={false}
            autoComplete="off"
            className="h-full w-full bg-transparent pl-[8px] text-[13px] text-gold-1 outline-none placeholder:text-grey-2"
          />
          <Hint typed={name} rest={nameHint} className="left-[8px]" />
        </div>
        <Hash size={11} strokeWidth={2.5} className="shrink-0 text-[#a09b8c]" />
        <div className="relative h-full w-[58px] shrink-0">
          <input
            ref={tagRef}
            value={tag}
            onChange={(e) => {
              setTag(e.target.value.replace(/#/g, ""));
              setOpen(true);
            }}
            onFocus={() => {
              setOnTag(true);
              setOpen(true);
            }}
            onBlur={() => setOnTag(false)}
            onClick={() => setOpen(true)}
            placeholder={tagHint ? "" : t("Tag")}
            aria-label={t("Tag")}
            spellCheck={false}
            autoComplete="off"
            maxLength={5}
            className="h-full w-full bg-transparent pl-[4px] text-[13px] text-gold-1 outline-none placeholder:text-grey-2"
          />
          <Hint typed={tag} rest={tagHint} className="left-[4px]" />
        </div>
        {/* With two fields, Enter submits only when the form has a submit button. */}
        <button type="submit" hidden aria-hidden tabIndex={-1} />
        <span className="flex w-[22px] shrink-0 justify-center">
          <AnimatePresence mode="wait" initial={false}>
            {busy ? (
              <motion.span key="busy" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade}>
                <Spinner size={12} />
              </motion.span>
            ) : searched ? (
              <motion.button
                key="clear"
                type="button"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={fade}
                onClick={clear}
                title={t("Back to my profile")}
                aria-label={t("Back to my profile")}
                className="text-grey-2 transition-colors hover:text-gold-1"
              >
                <X size={13} />
              </motion.button>
            ) : null}
          </AnimatePresence>
        </span>
      </form>
      <SuggestionMenu list={list} anchor={formRef} minWidth={480} align="right" />
      <button
        type="button"
        onClick={() => {
          // The client's gear opens the background picker.
          setSessionValue("profile.tab", "backgrounds");
          useNav.getState().go("profile-studio");
        }}
        title={t("Change background")}
        aria-label={t("Change background")}
        // The client's round gear: a gold ring on a dark face.
        className="flex h-[32px] w-[32px] items-center justify-center rounded-full border-2 border-[#a08a5c] bg-[#1e2328] text-[#cdbe91] shadow-[inset_0_0_0_1px_#010a13] transition-colors hover:border-gold-2 hover:text-gold-1"
      >
        <Settings size={17} strokeWidth={2.2} />
      </button>
    </div>
  );
}
