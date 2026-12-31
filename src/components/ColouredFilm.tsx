// A small film of the client's with both its gold and its blue in it, over a picture of the same thing: in a
// theme it needs the pictures' own filter, or the two don't match. That filter over a playing film makes the
// client's window go black in places (lib/themeArt.ts), so the film is drawn on a canvas with it instead.
// For small ones only: each frame is worked out anew.
import { useEffect, useRef, type CSSProperties } from "react";
import { pictureFilter } from "@/lib/themeArt";
import { useShownTheme } from "@/stores/theme";

interface Props {
  src: string;
  loop?: boolean;
  style: CSSProperties & { width: number; height: number };
  /** It shows its first frame. */
  onPlaying?: () => void;
  onEnded?: () => void;
  onError?: () => void;
}

export function ColouredFilm(props: Props) {
  const filter = pictureFilter(useShownTheme());
  const { src, loop, style, onPlaying, onEnded, onError } = props;
  if (filter === "none") return <video src={src} autoPlay muted playsInline disablePictureInPicture loop={loop} style={style} onPlaying={onPlaying} onEnded={onEnded} onError={onError} />;
  return <Drawn {...props} filter={filter} />;
}

function Drawn({ src, loop, style, onPlaying, onEnded, onError, filter }: Props & { filter: string }) {
  const film = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const shown = useRef(onPlaying);
  shown.current = onPlaying;
  const { width, height } = style;
  useEffect(() => {
    const el = film.current;
    const pen = canvas.current?.getContext("2d");
    if (!el || !pen) return;
    let next = 0;
    let first = true;
    const draw = () => {
      const [w, h] = [Math.round(width * devicePixelRatio), Math.round(height * devicePixelRatio)];
      if (pen.canvas.width !== w || pen.canvas.height !== h) Object.assign(pen.canvas, { width: w, height: h });
      pen.clearRect(0, 0, w, h);
      pen.filter = filter;
      pen.drawImage(el, 0, 0, w, h);
      if (first) shown.current?.();
      first = false;
      next = el.requestVideoFrameCallback(draw);
    };
    next = el.requestVideoFrameCallback(draw);
    return () => el.cancelVideoFrameCallback(next);
  }, [src, width, height, filter]);
  return (
    <>
      <video ref={film} src={src} autoPlay muted playsInline disablePictureInPicture loop={loop} className="own-art pointer-events-none" style={{ ...style, opacity: 0 }} onEnded={onEnded} onError={onError} />
      <canvas ref={canvas} aria-hidden className="pointer-events-none" style={style} />
    </>
  );
}
