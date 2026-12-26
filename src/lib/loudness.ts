// How loud the sign-in screen's videos play for a place on the volume slider. The ear hears loudness in steps
// of decibels: a share given straight to the player is still loud at 5 % (26 dB down). Squared, each part of
// the slider does about as much as it looks like, and all the way up stays below the video's own loudness.
const LOUDEST = 0.6;

/** 0 to 100 on the slider, to the player's 0 to 1. */
export const gainOf = (slider: number): number => LOUDEST * (Math.min(100, Math.max(0, slider)) / 100) ** 2;

/** For YouTube's player, which takes whole numbers from 0 to 100 only: quiet is never rounded to nothing. */
export const youtubeVolume = (volume: number): number => (volume > 0 ? Math.max(1, Math.round(volume)) : 0);
