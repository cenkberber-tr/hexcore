// The hexagon cells that turn the client into Hexcore (and back): the window is tiled with them
// from the emblem's middle, and they open outwards. Two sides draw from these numbers at the same
// moment: the page cuts Hexcore's UI to the open cells, the 3D scene lights their rims.
import { CENTRE_Y, OPEN, SPREAD } from "./timing";

/** A cell from its middle to a corner, in pixels. */
export const CELL = 58;
/** How much of the way one cell takes to open; the rest is its turn coming. */
const SHARE = 0.3;

export interface Cell {
  /** Middle, in pixels from the window's top left. */
  x: number;
  y: number;
  /** When its turn comes, 0 (the emblem) to 1 (the farthest corner). */
  at: number;
}

/** Cells that cover a window of this size, points up as the emblem. */
export function makeCells(width: number, height: number): Cell[] {
  const middle = { x: width / 2, y: height * CENTRE_Y };
  const across = Math.sqrt(3) * CELL;
  const down = 1.5 * CELL;
  const far = Math.hypot(width / 2, height * Math.max(CENTRE_Y, 1 - CENTRE_Y)) + CELL;
  const rows = Math.ceil((height * Math.max(CENTRE_Y, 1 - CENTRE_Y) + CELL) / down);
  const columns = Math.ceil((width / 2 + CELL) / across) + 1;
  const cells: Cell[] = [];
  for (let r = -rows; r <= rows; r++) {
    for (let c = -columns; c <= columns; c++) {
      const x = middle.x + (c + (r % 2 ? 0.5 : 0)) * across;
      const y = middle.y + r * down;
      if (x < -across / 2 || x > width + across / 2 || y < -CELL || y > height + CELL) continue;
      // A little unevenness, the same at every start, so the edge is torn and not a circle.
      const uneven = Math.abs(Math.sin(r * 127.1 + c * 311.7) * 43758.5453) % 1;
      const away = Math.hypot(x - middle.x, y - middle.y) / far;
      cells.push({ x, y, at: Math.min(1, Math.max(0, away + (uneven - 0.5) * 0.16 * Math.min(1, away * 4))) });
    }
  }
  return cells;
}

/** How far the opening has spread at the scene's time `t`, 0 to 1. */
export const spreadAt = (t: number) => Math.min(1, Math.max(0, (t - OPEN) / SPREAD));

/** How open a cell is, 0 to 1, once the opening has spread this far. */
export function openness(cell: Cell, spread: number): number {
  const s = Math.min(1, Math.max(0, (spread * (1 + SHARE) - cell.at) / SHARE));
  return 1 - (1 - s) ** 3;
}

/** The open cells as a CSS path, to cut the page to. */
export function openPath(cells: Cell[], spread: number): string {
  let path = "";
  for (const cell of cells) {
    const open = openness(cell, spread);
    if (open <= 0) continue;
    // A hair larger than the cell: no gaps between open neighbours.
    const r = CELL * open * 1.015;
    const w = (r * Math.sqrt(3)) / 2;
    const { x, y } = cell;
    path += `M${x.toFixed(1)} ${(y - r).toFixed(1)}l${w.toFixed(1)} ${(r / 2).toFixed(1)}v${r.toFixed(1)}l${(-w).toFixed(1)} ${(r / 2).toFixed(1)}l${(-w).toFixed(1)} ${(-r / 2).toFixed(1)}v${(-r).toFixed(1)}z`;
  }
  return path || "M0 0z";
}
