import { describe, expect, it } from "vitest";
import { t } from "@/i18n";
import { canRefund, refundError, refundState } from "@/lib/storeHistory";

describe("store refunds", () => {
  const p = { transactionId: "1", inventoryType: "CHAMPION_SKIN", refundable: true };
  it("offers only what the store takes back", () => {
    expect(canRefund(p)).toBe(true);
    expect(canRefund({ ...p, refundable: false })).toBe(false);
    expect(canRefund({ ...p, tags: ["non-refundable"] })).toBe(false);
    expect(canRefund({ ...p, inventoryType: undefined })).toBe(false);
  });
  it("says why not", () => {
    expect(refundState({ ...p, refundMessage: "REFUND_FAILURE_ALREADY_REFUNDED" })).toBe(t("Refunded"));
    expect(refundState(p)).toBe(t("Not Refundable"));
    const fresh = { ...p, refundable: false, datePurchasedIso8601: "2026-12-29T06:12:14Z" };
    const bought = Date.parse(fresh.datePurchasedIso8601);
    expect(refundState(fresh, bought + 30_000)).toBe(t("Not refundable yet"));
    expect(refundState(fresh, bought + 3_600_000)).toBe(t("Not Refundable"));
    expect(refundState({ ...fresh, tags: ["non-refundable"] }, bought + 30_000)).toBe(t("Not Refundable"));
    expect(refundError('store 400: ["refund.alreadyRefunded"]')).toBe(t("Already refunded"));
    expect(refundError("store 500: ")).toBe(t("There appears to be a problem with your refund, please retry in a few minutes or contact player support for assistance."));
  });
});
