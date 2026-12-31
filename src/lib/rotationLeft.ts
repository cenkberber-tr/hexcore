// "13g. 15sa. 34dk.": the time left as the client's shop and Sanctum timers write it (English: "13d 15h 34m").
import { t } from "@/i18n";

export function rotationLeft(ends: string | number | null | undefined): string | null {
  if (!ends) return null;
  const min = Math.floor((new Date(ends).getTime() - Date.now()) / 60000);
  if (!Number.isFinite(min) || min < 0) return null;
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d > 0) return t("{d}d {h}h {m}m##timer", { d, h, m });
  if (h > 0) return t("{h}h {m}m##timer", { h, m });
  return t("{m}m##timer", { m: Math.max(1, m) });
}
