// The app mark: a gold hexagon with a carved H round a hextech core, rendered from our own model
// (scripts/make-logo.py makes it and the exe's icons). Small sizes use the render with a bolder
// letter; logo-glow.webp is the same mark with its blue halo, for large uses.
import logo from "@/assets/logo.webp";
import small from "@/assets/logo-small.webp";

export function AppLogo({ size = 34 }: { size?: number }) {
  return (
    <img
      src={size <= 48 ? small : logo}
      alt=""
      aria-hidden
      draggable={false}
      width={size}
      height={size}
      className="shrink-0 drop-shadow-[0_0_6px_rgba(58,168,255,0.35)]"
    />
  );
}
