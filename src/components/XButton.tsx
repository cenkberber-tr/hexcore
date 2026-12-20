// The client's plain round X (lol-parties button-x): a gold ring, dark face, gold cross. For
// leaving a screen; its other small round button (RoundButton) has points on its sides.
const ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-parties/global/default/button-x";
const LAYER = "absolute inset-0 bg-contain bg-center bg-no-repeat transition-opacity duration-150";

export function XButton({ label, size = 32, className = "", ...rest }: { label: string; size?: number } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children" | "type">) {
  return (
    <button type="button" title={label} aria-label={label} {...rest} className={`group/x relative block shrink-0 rounded-full disabled:opacity-50 ${className}`} style={{ width: size, height: size }}>
      <span aria-hidden className={LAYER} style={{ backgroundImage: `url(${ART}.png)` }} />
      <span aria-hidden className={`${LAYER} opacity-0 group-enabled/x:group-hover/x:opacity-100`} style={{ backgroundImage: `url(${ART}-over.png)` }} />
      <span aria-hidden className={`${LAYER} opacity-0 group-enabled/x:group-active/x:opacity-100`} style={{ backgroundImage: `url(${ART}-down.png)` }} />
    </button>
  );
}
