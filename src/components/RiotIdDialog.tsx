// Riot ID change through the client's own endpoints (the same ones the
// League client's name-change screen uses): validate first, then save.
import { useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { ConfirmDialog, Spinner } from "./ui";
import { invoke } from "@tauri-apps/api/core";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import { notify } from "@/stores/notifications";
import { localeTag, t, tk } from "@/i18n";

interface AliasAvailability {
  isSuccess: boolean;
  errorCode: "no_error" | "name_change_forbidden" | "name_not_available" | "rate_limited" | "server_error" | string;
  errorMessage: string;
}

const ERRORS: Record<string, string> = {
  name_change_forbidden: tk("You can't change your Riot ID right now."),
  name_not_available: tk("This Riot ID isn't available."),
  rate_limited: tk("Too many attempts. Try again later."),
  server_error: tk("Riot's server returned an error. Try again later."),
};

/** From the Riot Client's local API (src-tauri/src/riotclient.rs). */
interface AliasInfo {
  createdAt: number | null;
  eligibleAfter: number | null;
  errorCode: string | null;
  errorMessage: string | null;
}

const fmtDate = (ms: number) => new Date(ms).toLocaleString(localeTag(), { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });

function AliasTiming({ info }: { info: AliasInfo | null }) {
  if (!info || (!info.createdAt && !info.eligibleAfter)) return null;
  const waiting = info.eligibleAfter !== null && info.eligibleAfter > Date.now() + 60_000;
  const days = waiting ? Math.ceil((info.eligibleAfter! - Date.now()) / 86_400_000) : 0;
  return (
    <div className={`mt-2 border px-3 py-2 text-[12px] ${waiting ? "border-loss/50 bg-loss/10 text-[#f2c4c4]" : "border-hex-line text-grey-1"}`}>
      {info.createdAt && <div>{t("Current Riot ID set on {date}.", { date: fmtDate(info.createdAt) })}</div>}
      {waiting ? (
        <div className="font-semibold">{t("You can change it again on {date} ({n} days left).", { date: fmtDate(info.eligibleAfter!), n: days })}</div>
      ) : info.eligibleAfter !== null ? (
        <div className="text-[#0acb6c]">{t("Riot allows a change now.")}</div>
      ) : null}
      {info.errorMessage && <div className="mt-1 text-grey-muted">{t("Riot says: {message}", { message: info.errorMessage })}</div>}
    </div>
  );
}

export function RiotIdDialog({
  open,
  current,
  onClose,
  onChanged,
}: {
  open: boolean;
  current: { gameName: string; tagLine: string };
  onClose: () => void;
  onChanged: () => void;
}) {
  const [gameName, setGameName] = useState(current.gameName);
  const [tagLine, setTagLine] = useState(current.tagLine);
  const [free, setFree] = useState<boolean | null>(null);
  const [aliasInfo, setAliasInfo] = useState<AliasInfo | null>(null);
  const [checked, setChecked] = useState<{ key: string; result: AliasAvailability } | null>(null);
  const [busy, setBusy] = useState(false);
  // Last step: the user must confirm the 90-day lock before anything is saved.
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!open) return;
    setGameName(current.gameName);
    setTagLine(current.tagLine);
    setChecked(null);
    setConfirming(false);
    lcu
      .get<boolean>("/lol-summoner/v1/riot-alias-free-eligibility")
      .then(setFree)
      .catch(() => setFree(null));
    setAliasInfo(null);
    invoke<AliasInfo>("riot_alias_info")
      .then(setAliasInfo)
      .catch(() => setAliasInfo(null));
  }, [open, current.gameName, current.tagLine]);

  const key = `${gameName.trim()}#${tagLine.trim()}`;
  const unchanged = gameName.trim() === current.gameName && tagLine.trim() === current.tagLine;
  const validated = checked?.key === key && checked.result.isSuccess;
  useEffect(() => setConfirming(false), [key]);

  async function validate() {
    setBusy(true);
    try {
      const result = await lcu.post<AliasAvailability>("/lol-summoner/v1/validate-alias", { gameName: gameName.trim(), tagLine: tagLine.trim() });
      setChecked({ key, result });
    } catch (e) {
      notify.error(t("Could not check the Riot ID"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    try {
      const result = await lcu.post<AliasAvailability>("/lol-summoner/v1/save-alias", { gameName: gameName.trim(), tagLine: tagLine.trim() });
      if (!result.isSuccess) {
        setChecked({ key, result });
        return;
      }
      notify.success(t("Riot ID changed"), key);
      onChanged();
      onClose();
    } catch (e) {
      notify.error(t("Could not change the Riot ID"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const error = checked?.key === key && !checked.result.isSuccess ? checked.result : null;

  return (
    <ConfirmDialog
      open={open}
      title={t("Change Riot ID")}
      confirmLabel={!validated ? t("Check availability") : confirming ? t("Yes, change it") : t("Change Riot ID")}
      danger={validated}
      busy={busy}
      confirmDisabled={unchanged || !gameName.trim() || !tagLine.trim()}
      onCancel={onClose}
      onConfirm={() => {
        if (!validated) void validate();
        else if (!confirming) setConfirming(true);
        else void save();
      }}
    >
      <div className="text-left">
        <div className="flex gap-2">
          <input
            className="lol-input flex-[3]"
            value={gameName}
            maxLength={16}
            onChange={(e) => setGameName(e.target.value)}
            placeholder={t("Name")}
            spellCheck={false}
          />
          <div className="flex items-center text-grey-faint">#</div>
          <input
            className="lol-input flex-1"
            value={tagLine}
            maxLength={5}
            onChange={(e) => setTagLine(e.target.value)}
            placeholder={t("Tag")}
            spellCheck={false}
          />
        </div>
        <div className="mt-3 min-h-[20px] text-[12px]">
          {busy && <Spinner size={14} />}
          {!busy && validated && (
            <span className="flex items-center gap-1.5 text-[#0acb6c]">
              <CheckCircle2 size={14} /> {t("{id} is available.", { id: key })}
            </span>
          )}
          {!busy && error && (
            <span className="flex items-center gap-1.5 text-loss">
              <XCircle size={14} className="shrink-0" /> {ERRORS[error.errorCode] ? t(ERRORS[error.errorCode]!) : error.errorMessage || error.errorCode}
            </span>
          )}
          {/* Riot's own explanation (often the reason or the date it opens up again), when it says more than the code. */}
          {!busy && error && ERRORS[error.errorCode] && error.errorMessage && error.errorMessage !== error.errorCode && (
            <div className="mt-1 pl-5 text-[11px] text-grey-muted">{t("Riot says: {message}", { message: error.errorMessage })}</div>
          )}
        </div>
        <AliasTiming info={aliasInfo} />
        <p className="mt-2 text-[12px] text-grey-faint">
          {free === true
            ? t("You have a free Riot ID change available.")
            : free === false
              ? t("You don't have a free Riot ID change. Riot may charge for this change or refuse it.")
              : null}{" "}
          {t("Riot limits how often a Riot ID can change. Your friends keep you either way.")}
        </p>
        {confirming && (
          <div className="mt-3 border border-loss/50 bg-loss/10 px-3 py-2 text-[12px] text-[#f2c4c4]">
            {t("After changing to {id} you can't change your Riot ID again for 90 days. Continue?", { id: key })}
          </div>
        )}
      </div>
    </ConfirmDialog>
  );
}
