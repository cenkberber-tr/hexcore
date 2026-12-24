// The pieces every section of Settings and of the Hexcore Panel is made of.
import { useEffect, type ReactNode, type RefObject } from "react";
import { Panel } from "@/components/ui";
import { useNav, type PageId } from "@/stores/navigation";
import { useSettingsDialog } from "@/stores/settingsDialog";

/** A section's page: its panels under each other. */
export function Page({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-4">{children}</div>;
}

/** A panel of rows with a line between them. */
export function Rows({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel title={title} bodyClassName="divide-y divide-hex-line py-1">
      {children}
    </Panel>
  );
}

/** One setting, under its id in settingsIndex.ts: a search result scrolls here and lights it up. */
export function Item({ id, flush = false, children }: { id: string; flush?: boolean; children: ReactNode }) {
  return (
    <div data-setting={id} className={flush ? "" : "px-5"}>
      {children}
    </div>
  );
}

/** One row: a title, what it does, and its control on the right. */
export function Row({ title, detail, children }: { title: string; detail?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <span className="min-w-0">
        <span className="block text-[13px] text-gold-1">{title}</span>
        {detail && <span className="block text-[12px] text-grey-faint">{detail}</span>}
      </span>
      <div className="flex shrink-0 gap-2">{children}</div>
    </div>
  );
}

/** Puts a row in the middle of the box it scrolls in (a taller one: its top), and moves nothing around that box. */
function showRow(row: Element) {
  let box = row.parentElement;
  while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
  if (!box) return;
  const r = row.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  box.scrollTop += r.top - b.top - Math.max(0, (b.height - r.height) / 2);
}

/** A setting chosen in the search: its row comes into view and lights up briefly. */
export function useFound(page: RefObject<HTMLElement>, found: { id: string } | null) {
  useEffect(() => {
    if (!found) return;
    let row: Element | null = null;
    let tries = 0;
    let timer = 0;
    // Some panels come a moment later, once the app has answered.
    const look = () => {
      row = page.current?.querySelector(`[data-setting="${found.id}"]`) ?? null;
      if (!row) {
        if (++tries < 20) timer = window.setTimeout(look, 50);
        return;
      }
      showRow(row);
      row.classList.add("setting-found");
      timer = window.setTimeout(() => row?.classList.remove("setting-found"), 2000);
    };
    look();
    return () => {
      window.clearTimeout(timer);
      row?.classList.remove("setting-found");
    };
  }, [found, page]);
}

/** Open another page from Settings: the dialog closes on the way. */
export function goTo(page: PageId) {
  useSettingsDialog.getState().hide();
  useNav.getState().go(page);
}
