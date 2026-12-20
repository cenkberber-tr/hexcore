// The pieces every Settings section is made of.
import type { ReactNode } from "react";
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

/** Open another page from Settings: the dialog closes on the way. */
export function goTo(page: PageId) {
  useSettingsDialog.getState().hide();
  useNav.getState().go(page);
}
