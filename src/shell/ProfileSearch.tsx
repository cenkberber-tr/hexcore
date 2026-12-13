// The client's player search on the profile pages: "Player name # Tag" at the
// right end of the sub-tab row, with the gear next to it. A found player opens
// in Profile › Overview (same region, through the client); the × returns to
// your own profile. Typing "Name#TAG" in the name field fills both fields.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Hash, Settings, X } from "lucide-react";
import { Spinner } from "@/components/ui";
import { DURATION, useTransition } from "@/components/motion";
import type { SearchedPlayer } from "@/features/profile/ProfileOverview";
import { errorMessage } from "@/lib/format";
import { lcu, LcuError } from "@/lib/lcu";
import { useNav } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { setSessionValue } from "@/stores/sessionState";
import { t } from "@/i18n";

export function ProfileSearch() {
  const searched = useNav((s) => (s.page === "profile" ? (s.view.player as SearchedPlayer | undefined) : undefined));
  const [name, setName] = useState("");
  const [tag, setTag] = useState("");
  const [busy, setBusy] = useState(false);
  const tagRef = useRef<HTMLInputElement>(null);
  const fade = useTransition(DURATION.micro);

  // Show who is on screen; empty again when back on your own profile.
  useEffect(() => {
    const [n = "", g = ""] = searched?.riotId.split("#") ?? [];
    setName(n);
    setTag(g);
  }, [searched]);

  function onName(v: string) {
    const i = v.indexOf("#");
    if (i < 0) return setName(v);
    setName(v.slice(0, i));
    setTag(v.slice(i + 1).replace(/#/g, ""));
    tagRef.current?.focus();
  }

  async function search(e: FormEvent) {
    e.preventDefault();
    const gameName = name.trim();
    const tagLine = tag.trim();
    if (!gameName) return;
    if (!tagLine) {
      tagRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const found = await lcu.get<{ puuid: string }>(
        `/lol-summoner/v1/alias/lookup?gameName=${encodeURIComponent(gameName)}&tagLine=${encodeURIComponent(tagLine)}`,
      );
      const me = await lcu.get<{ puuid: string }>("/lol-summoner/v1/current-summoner").catch(() => null);
      const nav = useNav.getState();
      if (nav.page !== "profile") nav.go("profile");
      useNav.getState().setView("player", found.puuid === me?.puuid ? undefined : ({ puuid: found.puuid, riotId: `${gameName}#${tagLine}` } satisfies SearchedPlayer));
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
      <form onSubmit={(e) => void search(e)} className="flex h-[31px] w-[240px] items-center border border-[#785a28] bg-[#010a13]/90 transition-colors focus-within:border-gold-3">
        <input
          value={name}
          onChange={(e) => onName(e.target.value)}
          placeholder={t("Player Name")}
          spellCheck={false}
          className="h-full min-w-0 flex-1 bg-transparent pl-[8px] text-[13px] text-gold-1 outline-none placeholder:text-grey-2"
        />
        <Hash size={11} strokeWidth={2.5} className="shrink-0 text-[#a09b8c]" />
        <input
          ref={tagRef}
          value={tag}
          onChange={(e) => setTag(e.target.value.replace(/#/g, ""))}
          placeholder={t("Tag")}
          spellCheck={false}
          maxLength={5}
          className="h-full w-[58px] bg-transparent pl-[4px] text-[13px] text-gold-1 outline-none placeholder:text-grey-2"
        />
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
