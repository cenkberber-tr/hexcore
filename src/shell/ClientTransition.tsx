// Inside the client: the client turns into Hexcore, and back when Hexcore quits.
//
// Coming: this page is see-through (html[data-intro], set in host/clientHost.ts) and the client
// shows behind it. The emblem forms over it in 3D, bursts open, and hexagon cells spread from it:
// Hexcore's UI is cut to the open ones. Leaving is the same backwards, then the emblem goes out.
// The plugin around the frame says when: coming, once the client's own loading screen is gone
// (it lies over everything, and the client stutters until then); never during Match Found, champion
// select or a game (then Hexcore is just there, or just gone). Leaving, it waits for the answer
// before taking the frame away.
// With Reduce motion, or where the 3D scene can't run, the UI only fades. Clicks do nothing until it is over.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CLIENT_INTRO, toPlugin } from "@/host/clientHost";
import { useReduceMotion } from "@/components/motion";
import { makeCells, openPath, spreadAt } from "./splash/cells";
import { playCore } from "./splash/player";
import { CLOSE, LOCK, momentAt, OPEN, OPENED, SPREAD, VANISH, type Scene } from "./splash/timing";

const FADE_MS = 240;
/** A scene that draws nothing for this long is given up for a fade, in ms. */
const STALL_MS = 3000;

const ui = () => document.getElementById("root")!;

/** Cuts the UI to the cells open at the scene's time `t`; whole, the cut is taken off. */
function cutter() {
  let size = "";
  let cells = makeCells(0, 0);
  return (t: number) => {
    const spread = spreadAt(t);
    if (spread >= 1) {
      ui().style.clipPath = "none";
      return;
    }
    const now = `${window.innerWidth}x${window.innerHeight}`;
    if (now !== size) {
      size = now;
      cells = makeCells(window.innerWidth, window.innerHeight);
    }
    ui().style.clipPath = `path("${openPath(cells, spread)}")`;
  };
}

/** Fades the UI in or out, without the scene. */
function fade(to: 0 | 1, done: () => void) {
  const root = ui();
  root.style.clipPath = "none";
  root.style.opacity = String(1 - to);
  // Read once, so the fade starts from there.
  void root.offsetWidth;
  root.style.transition = `opacity ${FADE_MS}ms ease`;
  root.style.opacity = String(to);
  return window.setTimeout(done, FADE_MS + 20);
}

export function ClientTransition() {
  const reduceMotion = useReduceMotion();
  const [scene, setScene] = useState<Exclude<Scene, "window"> | null>(null);
  /** No effect this time, only a fade. */
  const plainly = useRef(false);
  const [started, setStarted] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const name = useRef<HTMLDivElement>(null);

  // The plugin says when to come, and asks before Hexcore quits.
  useEffect(() => {
    let told = false;
    const onMessage = (e: MessageEvent<{ type?: string; plain?: boolean } | null>) => {
      if (e.source !== window.parent) return;
      if (e.data?.type === "hexcore-enter" && "intro" in document.documentElement.dataset) {
        told = true;
        plainly.current = e.data.plain === true;
        setScene("enter");
      }
      if (e.data?.type !== "hexcore-leave") return;
      plainly.current = false;
      document.documentElement.dataset.leaving = "";
      setStarted(false);
      setScene("leave");
    };
    window.addEventListener("message", onMessage);
    // Opened without the effect, the page is whole from the start.
    toPlugin(CLIENT_INTRO ? "up" : "in");
    // Said again until the plugin answers: one lost in the client's busy start must not count.
    const again = window.setInterval(() => {
      if (!CLIENT_INTRO || told) window.clearInterval(again);
      else toPlugin("up");
    }, 250);
    return () => {
      window.clearInterval(again);
      window.removeEventListener("message", onMessage);
    };
  }, []);

  useEffect(() => {
    if (!scene || !box.current) return;
    let frame = 0;
    let timer = 0;
    let over = false;
    const finish = () => {
      if (over) return;
      over = true;
      cancelAnimationFrame(frame);
      player?.stop();
      const root = ui();
      if (scene === "enter") {
        root.style.clipPath = root.style.opacity = root.style.transition = "";
        delete document.documentElement.dataset.intro;
        toPlugin("in");
        setScene(null);
      } else {
        // Nothing of Hexcore is left to see; the plugin takes the frame away.
        root.style.clipPath = "circle(0)";
        toPlugin("left");
      }
    };
    const plain = () => {
      cancelAnimationFrame(frame);
      setStarted(false);
      timer = fade(scene === "enter" ? 1 : 0, finish);
    };
    const cut = cutter();
    const player = reduceMotion || plainly.current
      ? null
      : playCore(
          box.current,
          scene,
          () => {
            setStarted(true);
            const total = scene === "enter" ? OPENED : CLOSE + VANISH;
            const step = () => {
              // The UI and the name follow what the scene has drawn, never ahead of the emblem.
              const { s = 0, at = performance.now() } = player?.drawn() ?? {};
              if (performance.now() - at > STALL_MS) {
                player?.stop();
                return plain();
              }
              cut(momentAt(scene, s).t);
              for (const a of name.current?.getAnimations() ?? []) {
                a.pause();
                a.currentTime = s * 1000;
              }
              if (s >= total) return finish();
              frame = requestAnimationFrame(step);
            };
            step();
          },
          plain,
        );
    if (!player) plain();
    return () => {
      over = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      player?.stop();
    };
    // Decided when it starts; Reduce motion changing meanwhile doesn't restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene]);

  if (!scene) return null;
  const enter = scene === "enter";
  return createPortal(
    <div data-transition className="cursor-default select-none">
      {/* Behind the UI: the client dims a little while the emblem forms over it. */}
      <div
        aria-hidden
        className="fixed inset-0 z-[-1] bg-[radial-gradient(70%_70%_at_50%_43%,rgba(2,19,39,0.86)_0%,rgba(1,10,19,0.72)_60%,rgba(1,10,19,0.6)_100%)]"
        style={
          enter
            ? { opacity: started ? 1 : 0, transition: "opacity 500ms ease" }
            : { opacity: started ? 0 : 1, transition: `opacity ${VANISH * 1000}ms ease ${CLOSE * 1000}ms` }
        }
      />
      {/* Takes the clicks until the UI is whole and the last light gone. */}
      <div ref={box} className="fixed inset-0 z-[250]">
        {enter && started && (
          <div
            ref={name}
            aria-hidden
            className="absolute inset-x-0 top-[calc(43%+262px)] text-center font-display text-[26px] font-bold uppercase text-gold-1"
            style={{ animation: `hexcore-name ${OPEN + SPREAD * 0.2 - LOCK}s ease ${LOCK + 0.02}s both` }}
          >
            Hexcore
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
