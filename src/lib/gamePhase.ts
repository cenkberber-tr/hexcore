/** Champion select or a game: closing or restarting the client now costs a dodge or leaves the team a player short. */
const PLAYING = new Set(["ChampSelect", "GameStart", "InProgress", "Reconnect"]);
export const isPlaying = (phase: string | null | undefined) => PLAYING.has(phase ?? "");
