// Components that import each other in a circle send the dev server round and round: one save, and it
// renews them a thousand times a second for as long as the dev app runs (seen 2026-12-28).
import { describe, expect, it } from "vitest";

const files = import.meta.glob<string>(["/src/**/*.{ts,tsx}", "!/src/**/__tests__/**"], { query: "?raw", import: "default", eager: true });

function target(from: string, path: string): string | undefined {
  const base = path.startsWith("@/") ? `/src/${path.slice(2)}` : path.startsWith(".") ? new URL(path, `http://x${from}`).pathname : null;
  return base === null ? undefined : [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find((f) => f in files);
}

/** What a file imports as it loads; imports of types alone are gone by then. */
function importsOf(file: string): string[] {
  const out: string[] = [];
  for (const [, what, path] of files[file]!.matchAll(/^(?:import|export)\s+([^;"']*?)\s*from\s*["']([^"']+)["']/gm)) {
    const names = /^\{([^}]*)\}$/.exec(what!)?.[1]?.split(",").map((n) => n.trim()).filter(Boolean);
    if (/^type\s/.test(what!) || (names?.length && names.every((n) => n.startsWith("type ")))) continue;
    const to = target(file, path!);
    if (to) out.push(to);
  }
  return out;
}

describe("imports", () => {
  it("never lead a component back to itself", () => {
    const next = new Map(Object.keys(files).map((f) => [f, importsOf(f)]));
    const circles: string[] = [];
    const done = new Set<string>();
    const path: string[] = [];
    const walk = (f: string) => {
      const at = path.indexOf(f);
      if (at >= 0) {
        const circle = path.slice(at);
        if (circle.some((x) => x.endsWith(".tsx"))) circles.push([...circle, f].join(" -> "));
        return;
      }
      if (done.has(f)) return;
      path.push(f);
      next.get(f)!.forEach(walk);
      path.pop();
      done.add(f);
    };
    [...next.keys()].forEach(walk);
    expect(next.size).toBeGreaterThan(100);
    expect(circles).toEqual([]);
  });
});
