// What of Hexcore lies over the opening to the client's page: chat, menus, hover cards, notes, dialogs. The
// opening leaves these places out, so they are drawn whole and take their own clicks.

/** left, top, right, bottom. */
export type Box = [number, number, number, number];

const PICTURES = new Set(["IMG", "svg", "CANVAS", "VIDEO", "INPUT", "TEXTAREA"]);

function paints(el: Element): boolean {
  if (PICTURES.has(el.tagName)) return true;
  if ([...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue?.trim())) return true;
  const c = getComputedStyle(el);
  const clear = (colour: string) => colour === "transparent" || /[,/]\s*0(\.0+)?\)$/.test(colour);
  return !clear(c.backgroundColor) || c.backgroundImage !== "none" || (parseFloat(c.borderTopWidth) > 0 && !clear(c.borderTopColor));
}

/** The part two boxes share; null without one worth a pixel. */
export function shared(a: Box, b: Box): Box | null {
  const box: Box = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
  return box[2] - box[0] > 1 && box[3] - box[1] > 1 ? box : null;
}

/** Boxes that touch become the one around them, until none do: the opening is cut around each once. */
export function merged(boxes: Box[]): Box[] {
  const out: Box[] = [];
  for (let box of boxes) {
    for (let i = 0; i < out.length; i++) {
      const o = out[i]!;
      if (box[0] > o[2] || o[0] > box[2] || box[1] > o[3] || o[1] > box[3]) continue;
      box = [Math.min(box[0], o[0]), Math.min(box[1], o[1]), Math.max(box[2], o[2]), Math.max(box[3], o[3])];
      out.splice(i, 1);
      // Grown, it may touch one already passed.
      i = -1;
    }
    out.push(box);
  }
  return out;
}

/** `page`: what the opening stands in for; `behind` marks what lies under it. */
export function floatsOver(page: Element, hole: Box, behind = "main, [data-behind], script, style"): Box[] {
  const found: Box[] = [];
  const walk = (el: Element) => {
    if (el.matches(behind)) return;
    const r = el.getBoundingClientRect();
    const over = shared([r.left, r.top, r.right, r.bottom], hole);
    // What holds the page is its ground (the shell's own dark), not something over it.
    if (over && !el.contains(page) && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && paints(el)) found.push(over);
    if (el.tagName !== "svg") for (const c of el.children) walk(c);
  };
  walk(document.body);
  return merged(found);
}
