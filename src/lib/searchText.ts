// How every search box compares text.

/**
 * Lowercase without accents, dotted and dotless i alike: "irelia" finds "Irelia" (Turkish lowercase
 * alone makes that "ırelia") and "saldiri" finds "Saldırı".
 */
export const fold = (s: string) => s.toLocaleLowerCase("tr").normalize("NFKD").replace(/\p{M}/gu, "").replace(/ı/g, "i");
