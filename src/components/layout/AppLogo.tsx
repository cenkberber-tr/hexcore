// The app mark, a hextech core: the same drawing as the exe/installer icon
// (src-tauri/icons/source.png is logo.svg rendered at 1024 px), so both always match.
// logo-glow.svg is the same mark with its blue halo, for large uses.
import logo from "@/assets/logo.svg";

export function AppLogo({ size = 34 }: { size?: number }) {
  return (
    <img
      src={logo}
      alt=""
      aria-hidden
      draggable={false}
      width={size}
      height={size}
      className="shrink-0 drop-shadow-[0_0_6px_rgba(58,168,255,0.35)]"
    />
  );
}
