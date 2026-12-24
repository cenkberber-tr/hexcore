import { stripTags } from "@/lib/ddragon";

/**
 * Mission texts can hold markup (a <br>, or a support-site link around a
 * word). Shown as plain text: tags removed, the link's words kept, no URL.
 */
export const clean = (s: string) => stripTags(s).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
