import { describe, expect, it } from "vitest";
import { migrateSettings as migrate, useSettings } from "@/stores/settings";

describe("settings: caching mode", () => {
  it("starts on, with 1 GB", () => {
    expect(useSettings.getState()).toMatchObject({ cacheMode: true, cacheLimitGb: 1 });
  });

  it("turns on for those who had it off while that was the default", () => {
    expect(migrate({ cacheMode: false, cacheLimitGb: 2 }, 3)).toMatchObject({ cacheMode: true, cacheLimitGb: 1 });
  });

  it("keeps the limit of those who had turned it on, and an off chosen since", () => {
    expect(migrate({ cacheMode: true, cacheLimitGb: 4 }, 3)).toMatchObject({ cacheMode: true, cacheLimitGb: 4 });
    expect(migrate({ cacheMode: false, cacheLimitGb: 0.5 }, 4)).toMatchObject({ cacheMode: false, cacheLimitGb: 0.5 });
  });
});
