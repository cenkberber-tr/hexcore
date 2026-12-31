// What a chat message says, with the game's emotes drawn in place of their codes. A message of nothing
// but up to three of them (or emoji) is drawn larger: a friend's chat has more room than a lobby's.
import { bigEmoji, splitEmotes } from "@/lib/chatEmotes";
import { GameImage } from "./ui";

const LARGE = { chat: [80, 60], room: [44, 44] } as const;

export function ChatText({ text, large }: { text: string; /** Where it stands, if a message of only emotes may be larger there. */ large?: keyof typeof LARGE }) {
  const count = large ? bigEmoji(text) : 0;
  const px = count ? LARGE[large!][count === 1 ? 0 : 1] : 0;
  return splitEmotes(text).map((p, i) =>
    typeof p === "string" ? (
      px ? (
        <span key={i} className="align-middle" style={{ fontSize: Math.round(px * 0.6), lineHeight: `${px}px` }}>
          {p}
        </span>
      ) : (
        p
      )
    ) : px ? (
      <span key={i} title={`:${p.code}:`} className="mx-[2px] inline-block align-middle" style={{ width: px, height: px }}>
        <GameImage src={p.url} alt={`:${p.code}:`} className="h-full w-full !bg-transparent object-contain" />
      </span>
    ) : (
      // Taller than the text, but pulled in above and below, so the line keeps its height.
      <span key={i} title={`:${p.code}:`} className="-my-[0.4em] mx-[1px] inline-block h-[1.9em] w-[1.9em] align-middle">
        <GameImage src={p.url} alt={`:${p.code}:`} className="h-full w-full !bg-transparent object-contain" />
      </span>
    ),
  );
}
