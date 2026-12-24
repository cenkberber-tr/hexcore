// One of the client's pictures behind a box's content, on a layer of its own: the theme colours the
// picture (lib/themeArt.ts) and leaves what stands on it alone. The box needs `relative isolate`
// (or another position), and the classes that size the picture go here.
import type { CSSProperties } from "react";

export const ArtBack = ({ src, className = "", style }: { src: string; className?: string; style?: CSSProperties }) => (
  <span aria-hidden className={`pointer-events-none absolute inset-0 -z-10 bg-no-repeat ${className}`} style={{ backgroundImage: `url(${src})`, ...style }} />
);
