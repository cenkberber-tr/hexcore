// A YouTube video as a backdrop: the old login screens, which exist nowhere else. It shows on the
// stage over the other backdrops, once it plays cleanly. For another round a second player gets
// ready unseen shortly before the end and fades in over the first, picture and sound. Held, it gets
// ready and waits; it then shows at once. Asked for without that, its sound comes before its picture.
import { useEffect, useLayoutEffect, useRef } from "react";
import { useSoundLevel } from "./useVideoSound";
import { borrow, FADE_MS, setStage, type Loan } from "./youtubePlayers";

/** Where the players show; over the pictures and videos. */
export function YouTubeStage() {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    setStage(el.current);
    return () => setStage(null);
  }, []);
  return <div ref={el} className="absolute inset-0 isolate" />;
}

export function YouTubeLayer({
  id,
  zoom,
  heard,
  held,
  leaving,
  onReady,
  onFail,
}: {
  id: string;
  zoom: number;
  heard: boolean;
  held: boolean;
  /** Another backdrop fades in: out of its way. */
  leaving: boolean;
  /** It shows, and has this many seconds until the next round. */
  onReady: (seconds: number) => void;
  onFail: () => void;
}) {
  const level = useSoundLevel(heard);
  const latest = useRef({ level, held, onReady, onFail });
  latest.current = { level, held, onReady, onFail };
  const onShow = useRef<Loan | null>(null);
  /** The first round: getting ready, or ready and held. */
  const first = useRef<{ loan: Loan | null; ready: boolean }>({ loan: null, ready: false });

  const begin = useRef(() => undefined as void);
  begin.current = () => {
    const { loan } = first.current;
    if (!loan) return;
    onShow.current = loan;
    loan.show();
    loan.setLevel(latest.current.level);
    latest.current.onReady(loan.left());
  };

  useEffect(() => {
    const loans = new Set<Loan>();
    const timers: number[] = [];
    const round = () => {
      const loan = borrow({
        id,
        zoom,
        onReady: () => {
          const before = onShow.current;
          if (!before) {
            first.current.ready = true;
            if (latest.current.held) loan?.hold();
            else begin.current();
            return;
          }
          onShow.current = loan;
          loan?.show();
          loan?.setLevel(latest.current.level);
          before.setLevel(0);
          timers.push(
            window.setTimeout(() => {
              before.release();
              loans.delete(before);
            }, FADE_MS),
          );
        },
        onEnding: round,
        onFail: () => latest.current.onFail(),
      });
      if (loan) {
        loans.add(loan);
        if (!first.current.loan) {
          first.current.loan = loan;
          loan.setLevel(latest.current.level);
        }
      } else latest.current.onFail();
    };
    round();
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      loans.forEach((l) => l.release());
      onShow.current = null;
      first.current = { loan: null, ready: false };
    };
  }, [id, zoom]);

  useEffect(() => {
    if (!held && first.current.ready && !onShow.current) begin.current();
  }, [held]);
  useEffect(() => (onShow.current ?? first.current.loan)?.setLevel(level), [level]);
  useEffect(() => {
    if (leaving) onShow.current?.hide();
    else onShow.current?.show();
  }, [leaving]);
  return null;
}
