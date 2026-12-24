// Keeps the profile background on your most played champion while that is on (lib/autoBackground):
// checked after connecting and after each game. Mounted once, with the app's engine.
import { useEffect } from "react";
import { applyMostPlayedBackground } from "@/lib/autoBackground";
import { useConnection } from "@/stores/connection";
import { useProfileKeep } from "@/stores/profileKeep";

export function useAutoBackground() {
  const epoch = useConnection((s) => s.epoch);
  const connected = useConnection((s) => s.status.state === "connected");
  const addListener = useConnection((s) => s.addListener);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = (delay: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (useProfileKeep.getState().mostPlayedBackground) void applyMostPlayedBackground().catch(() => undefined);
      }, delay);
    };
    if (connected) check(8000);
    const off = addListener((e) => {
      // The game is in the match history a little after its end screen.
      if (e.uri === "/lol-gameflow/v1/gameflow-phase" && e.data === "EndOfGame") check(15_000);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [epoch, connected, addListener]);
}
