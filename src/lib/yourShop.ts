// Whether the client's Your Shop is open, kept apart from the page (features/collection/YourShop)
// so the top bar's icon doesn't load the whole page.
import { useLcuQuery } from "@/hooks/useLcuQuery";

interface Status {
  hubEnabled: boolean;
  name: string;
  startTime: string;
  endTime: string;
}

const STATUS = "/lol-yourshop/v1/status";

/** The client's Your Shop icon (static assets, yourshop.svg). */
export const YOUR_SHOP_ICON = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/yourshop.svg";

/** When the dev app's sample offers end. */
export const SAMPLE_END = new Date(Date.now() + 9 * 86_400_000).toISOString();

/**
 * `live`: the client's Your Shop is open now. `sample`: it is closed and this is the dev
 * app, so the page shows sample offers.
 */
export function useYourShop(): { live: boolean; sample: boolean; endTime: string | null } {
  const { data } = useLcuQuery<Status>(STATUS, { refetchOn: ["/lol-yourshop/"], retry: false });
  const now = Date.now();
  const live = !!data?.hubEnabled && Date.parse(data.startTime) <= now && now < Date.parse(data.endTime);
  if (live) return { live: true, sample: false, endTime: data!.endTime };
  return { live: false, sample: import.meta.env.DEV, endTime: import.meta.env.DEV ? SAMPLE_END : null };
}

