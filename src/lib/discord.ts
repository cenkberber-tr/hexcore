/**
 * Hexcore's own Discord application ("League of Legends"), used for
 * Rich Presence when no other application ID is entered on the Discord page.
 * Application IDs are public; Discord shows the application's name after "Playing".
 */
export const DEFAULT_DISCORD_CLIENT_ID = "1575300121267281960";

/** The application ID in use: the one entered on the Discord page, else the app's own. */
export const discordClientId = (entered: string) => entered.trim() || DEFAULT_DISCORD_CLIENT_ID;
