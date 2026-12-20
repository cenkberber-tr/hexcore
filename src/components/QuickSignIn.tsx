// Quick sign-in while League isn't running: the saved accounts that can sign in
// on their own (password or kept session), most recently played first. A click
// opens the Accounts dialog and signs in there, with its usual confirmation and progress.
// Shown on every page that needs the client, and from the title bar's status.
import { useEffect, useState } from "react";
import { LogIn } from "lucide-react";
import { SummonerIcon } from "@/components/league";
import { Panel } from "@/components/ui";
import { accounts, type SavedAccount } from "@/lib/accounts";
import { timeAgo } from "@/lib/format";
import { isTauri } from "@/lib/lcu";
import { useAccountLogin } from "@/stores/accountLogin";
import { openAccounts } from "@/stores/accountsDialog";
import { useSettings } from "@/stores/settings";
import { t } from "@/i18n";

/** Quick sign-in shows this many accounts; the rest are in the Accounts dialog. */
const QUICK_MAX = 4;

/** Saved accounts that can sign in without typing anything, newest first (at most QUICK_MAX). */
/** The last list read, so a list that mounts again (the sign-in panel) shows at once. */
let lastList: SavedAccount[] | null = null;

export function useQuickSignInAccounts(): SavedAccount[] | null {
  const [list, setList] = useState<SavedAccount[] | null>(lastList);
  useEffect(() => {
    if (!isTauri()) return void setList([]);
    let alive = true;
    accounts
      .list()
      .then((l) => {
        lastList = l;
        if (alive) setList(l);
      })
      .catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, []);
  if (!list) return null;
  return list
    .filter((a) => a.hasPassword || a.hasSession)
    .sort((a, b) => (b.snapshot?.loginAt ?? 0) - (a.snapshot?.loginAt ?? 0))
    .slice(0, QUICK_MAX);
}

export function startQuickSignIn(a: SavedAccount) {
  useAccountLogin.getState().set({ quick: a.id });
  openAccounts(true);
}

function AccountButton({ a, onPicked, wide, compact }: { a: SavedAccount; onPicked?: () => void; wide?: boolean; compact?: boolean }) {
  const hidden = useSettings((s) => s.hideAccountInfo);
  const name = hidden ? a.label || "•••••" : a.gameName ? `${a.gameName}#${a.tagLine}` : a.label || a.username;
  return (
    <button
      className={`flex items-center gap-2.5 border border-grey-3 bg-hex-black/60 pl-1.5 pr-3 text-left transition-colors hover:border-gold-4 hover:bg-hex-raised/40 ${compact ? "py-1" : "py-1.5"} ${wide ? "w-full" : ""}`}
      onClick={() => {
        onPicked?.();
        startQuickSignIn(a);
      }}
      title={t("Sign in and start the client")}
    >
      <SummonerIcon id={a.snapshot?.profileIconId} size={compact ? 22 : 30} />
      <span className={`min-w-0 flex-1 ${compact ? "flex items-baseline gap-2" : ""}`}>
        <span className={`block truncate text-[13px] text-gold-1 ${wide ? "" : "max-w-[180px]"}`}>{name}</span>
        {a.snapshot?.loginAt ? <span className="block shrink-0 text-[11px] text-grey-faint">{timeAgo(a.snapshot.loginAt)}</span> : null}
      </span>
      <LogIn size={14} className="ml-1 shrink-0 text-teal-1" />
    </button>
  );
}

/** The panel at the top of a page that needs the client. Nothing when no account can sign in on its own. */
export function QuickSignInPanel() {
  const ready = useQuickSignInAccounts();
  if (!ready || ready.length === 0) return null;
  return (
    <Panel title={t("Quick sign-in")} className="mb-5" bodyClassName="flex flex-wrap gap-2 p-4">
      {ready.map((a) => (
        <AccountButton key={a.id} a={a} />
      ))}
    </Panel>
  );
}

/** The same accounts as a list, for the title bar's menu. */
export function QuickSignInList({ onPicked, compact }: { onPicked?: () => void; compact?: boolean }) {
  const ready = useQuickSignInAccounts();
  if (!ready) return null;
  if (ready.length === 0)
    return <div className="px-1 py-2 text-[12px] text-grey-faint">{t("No saved account can sign in on its own yet. Add one in Accounts.")}</div>;
  return (
    <div className={`flex flex-col ${compact ? "gap-1" : "gap-1.5"}`}>
      {ready.map((a) => (
        <AccountButton key={a.id} a={a} onPicked={onPicked} wide compact={compact} />
      ))}
    </div>
  );
}

/** The accounts as tiles in a centred row, for the "client is closed" welcome on every page. */
export function QuickSignInTiles() {
  const ready = useQuickSignInAccounts();
  if (!ready || ready.length === 0) return null;
  return (
    <div className="mt-[10px] flex w-full max-w-[660px] flex-col items-center gap-[10px] border-t border-hex-line pt-[18px]">
      <span className="lol-eyebrow">{t("Quick sign-in")}</span>
      <div className="flex max-w-[660px] flex-wrap justify-center gap-2">
        {ready.map((a) => (
          <AccountButton key={a.id} a={a} />
        ))}
      </div>
    </div>
  );
}
