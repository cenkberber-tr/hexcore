// What a chat message says, with the game's emotes drawn in place of their codes.
import { splitEmotes } from "@/lib/chatEmotes";
import { GameImage } from "./ui";

export function ChatText({ text }: { text: string }) {
  return splitEmotes(text).map((p, i) =>
    typeof p === "string" ? (
      p
    ) : (
      // Taller than the text, but pulled in above and below, so the line keeps its height.
      <span key={i} title={`:${p.code}:`} className="-my-[0.4em] mx-[1px] inline-block h-[1.9em] w-[1.9em] align-middle">
        <GameImage src={p.url} alt={`:${p.code}:`} className="h-full w-full !bg-transparent object-contain" />
      </span>
    ),
  );
}
