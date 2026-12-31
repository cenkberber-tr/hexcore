import { afterEach, describe, expect, it } from "vitest";
import { useSettings } from "@/stores/settings";
import { t } from "@/i18n";
import { formatDecimal, kda, winRate } from "../format";

describe("numbers follow the language", () => {
  const before = useSettings.getState().language;
  afterEach(() => useSettings.setState({ language: before }));

  it("writes them the English way", () => {
    useSettings.setState({ language: "en" });
    expect(formatDecimal(3.739, 2)).toBe("3.74");
    expect(formatDecimal(3, 1)).toBe("3.0");
    expect(kda(10, 4, 5)).toBe("3.75");
    expect(winRate(13, 12)).toBe("52%");
  });

  it("writes them the Turkish way", () => {
    useSettings.setState({ language: "tr" });
    expect(formatDecimal(3.739, 2)).toBe("3,74");
    expect(kda(10, 4, 5)).toBe("3,75");
    expect(winRate(13, 12)).toBe("%52");
  });
});

describe("English counts", () => {
  const before = useSettings.getState().language;
  afterEach(() => useSettings.setState({ language: before }));

  it("uses the singular for one", () => {
    useSettings.setState({ language: "en" });
    expect(t("{n} games", { n: 1 })).toBe("1 game");
    expect(t("Last {n} matches", { n: 1 })).toBe("Last 1 match");
    expect(t("{n} accounts", { n: 1 })).toBe("1 account");
    expect(t("{n} games", { n: 11 })).toBe("11 games");
    expect(t("{n} games", { n: "1.1" })).toBe("1.1 games");
  });

  it("leaves Turkish as it is", () => {
    useSettings.setState({ language: "tr" });
    expect(t("{n} accounts", { n: 1 })).toBe("1 hesap");
  });
});
