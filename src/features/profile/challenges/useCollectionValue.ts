// What the challenge cards and hover cards need (CollectionContext), put together from the client's
// answers and the app's own texts. Shared by Profile › Challenges and the identity window.
import { useMemo } from "react";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { nextReward, type CollectionChallenge } from "@/lib/challengeCollection";
import { useChallengeTexts } from "@/lib/gameData";
import type { ChallengeSummary, CurrentSummoner, Friend } from "@/lib/types";
import { t } from "@/i18n";
import type { Collection } from "./parts";

interface TitleEntry {
  itemId: number;
  challengeTitleData: { challengeId: number; level: string } | null;
}

/** `actions` must stay the same functions between draws. */
export function useCollectionValue(all: CollectionChallenge[], { openRequirements, goTo }: Pick<Collection, "openRequirements" | "goTo">): Collection {
  const { data: summary } = useLcuQuery<ChallengeSummary>("/lol-challenges/v1/summary-player-data/local-player", { refetchOn: ["/lol-challenges/v1/summary-player-data/local-player"] });
  const { data: allTitles } = useLcuQuery<Record<string, TitleEntry>>("/lol-challenges/v2/titles/all", { retry: false });
  const { data: friendList } = useLcuQuery<Friend[]>("/lol-chat/v1/friends");
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner");
  const texts = useChallengeTexts();
  return useMemo<Collection>(() => {
    const titles = new Map<string, number>();
    for (const entry of Object.values(allTitles ?? {})) {
      const d = entry.challengeTitleData;
      if (d) titles.set(`${d.challengeId}-${d.level}`, entry.itemId);
    }
    return {
      byId: new Map(all.map((c) => [c.id, c])),
      // In the app's language where it is known; "@x@" stands for the next level's count.
      text: (c) => {
        const tx = texts.challenge(c.id);
        const full = (s: string) => s.replace(/@\w+@/g, String(c.nextThreshold || c.currentThreshold));
        return { name: tx?.name || c.name, short: full(tx?.descriptionShort || c.descriptionShort), description: full(tx?.description || c.description) };
      },
      reward: (c) => {
        const next = nextReward(c);
        if (!next) return null;
        if (next.reward.category !== "TITLE") return { level: next.level, text: next.reward.name || t("New banner accent") };
        const id = titles.get(`${c.id}-${next.level}`);
        return { level: next.level, text: (id !== undefined && texts.title(id)) || next.reward.name || t("New title") };
      },
      friends: new Map((friendList ?? []).map((f) => [f.puuid, f])),
      ladderUpdate: summary?.apexLadderUpdateTime ?? 0,
      myIcon: me?.profileIconId,
      openRequirements,
      goTo,
    };
    // `texts` is a new object on every draw: what it holds changes once, when it is ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, allTitles, friendList, summary, me, texts.ready, openRequirements, goTo]);
}
