// What the accounts commands' error codes mean, for the Accounts list and the sign-in screen.
import { accountErrorCode } from "@/lib/accounts";
import { errorMessage } from "@/lib/format";
import { t, tk } from "@/i18n";

const ERRORS: Record<string, string> = {
  NOT_REMEMBERED: tk("The Riot Client isn't keeping this sign-in. Sign out, sign in again with \"Stay signed in\" ticked, then save."),
  NOT_SIGNED_IN: tk("Sign in to the client first."),
  GAME_RUNNING: tk("A match is running. Switch accounts after it ends."),
  SIGN_OUT_IN_GAME: tk("You can't sign out during champion select or a game."),
  RIOT_STILL_RUNNING: tk("The Riot Client didn't close. Close it yourself and try again."),
  RIOT_CLIENT_NOT_FOUND: tk("The Riot Client isn't installed where Windows says it is."),
  SESSION_MISSING: tk("This account's saved sign-in is missing. Sign in to it again and save it."),
  SESSION_UNREADABLE: tk("This sign-in was saved by another Windows user or PC and can't be used here."),
  PASSWORD_MISSING: tk("No password is saved for this account. Edit it and enter the password."),
  USERNAME_REQUIRED: tk("Enter the account's sign-in name."),
  PASSWORD_REQUIRED: tk("Enter the account's password."),
  DUPLICATE_USERNAME: tk("An account with this sign-in name is already saved."),
  RIOT_CLIENT_TIMEOUT: tk("The Riot Client didn't start in time. Try again."),
  RIOT_CLIENT_CLOSED: tk("The Riot Client was closed before the sign-in was done. Try again."),
  RENDERER_FAILED: tk("The Riot Client's sign-in screen couldn't be filled in. It's open now, so you can sign in there."),
  STILL_SIGNED_IN: tk("The Riot Client is still signed in to another account. Try again."),
  LOGIN_FAILED: tk("Riot refused the sign-in. Check the sign-in name and password."),
  CAPTCHA_REJECTED: tk("Riot's captcha check failed. Try again in a moment, or sign in in the Riot Client."),
  RATE_LIMITED: tk("Too many sign-in attempts. Wait a few minutes and try again."),
  ACCOUNT_MISMATCH: tk("The Riot Client signed in to a different account than the one you chose."),
  LOGIN_TIMEOUT: tk("The sign-in wasn't finished in time. Check the Riot Client."),
  LEAGUE_TIMEOUT: tk("The client didn't open for this account in time."),
  LEAGUE_LOGIN_ERROR: tk("The client couldn't sign in to this account (\"An unexpected error occurred while signing in\")."),
  LEAGUE_LAUNCH_FAILED: tk("Signed in, but the Riot Client didn't start the client. Start it from the Riot Client."),
  LEAGUE_NEEDS_UPDATE: tk("Signed in, but the client needs an update first. The Riot Client is open: press Update there, then Play."),
  SHOP_AUTH_FAILED: tk("Riot didn't give the client's sign-in token for this account."),
  SHOP_REGION_UNKNOWN: tk("This account's region servers aren't known yet."),
  SHOP_LOGIN_QUEUE: tk("The client's login queue didn't let this account in (the servers may be busy)."),
  SHOP_SESSION_FAILED: tk("The client didn't open a session for this account."),
  SHOP_READ_FAILED: tk("The Mythic shop couldn't be read for this account."),
  PASSPHRASE_TOO_SHORT: tk("The file password needs at least 6 characters."),
  WRONG_PASSPHRASE: tk("Wrong file password, or the file was changed."),
  NOT_AN_EXPORT: tk("This isn't a Hexcore accounts file."),
  PASSPHRASE_REQUIRED: tk("This file is protected. Enter the password it was exported with."),
};

/** A readable message for an accounts command error (its backend code, or the raw text). */
export function explainAccountError(e: unknown) {
  const c = accountErrorCode(e);
  return c && ERRORS[c.code] ? t(ERRORS[c.code]!, { detail: c.detail || "?" }) : errorMessage(e);
}
