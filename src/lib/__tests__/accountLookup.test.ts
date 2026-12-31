import { describe, expect, it, vi } from "vitest";
import { findAccount, spellings } from "@/lib/accountLookup";
import { LcuError } from "@/lib/lcu";

/** Finds as the client does: "I" and "İ" are "i", "ı" is a letter of its own. */
const client = (id: string) => {
  const fold = (x: string) => x.replace(/[Iİ]/g, "i").toLowerCase();
  return vi.fn(async (path: string) => {
    const q = new URLSearchParams(path.split("?")[1]);
    return (fold(`${q.get("gameName")}#${q.get("tagLine")}`) === fold(id) ? { puuid: "p" } : { puuid: "" }) as never;
  });
};

describe("finding an account by its Riot ID", () => {
  it("asks once for a plain name, found or not", async () => {
    const get = client("Kas Adam#125");
    expect(await findAccount("KAS ADAM", "125", get)).toEqual({ puuid: "p" });
    expect(get).toHaveBeenCalledTimes(1);
    expect(spellings("Kas Adam", "125")).toHaveLength(1);
    // Nobody: an empty id is no account.
    expect(await findAccount("Kas Adam", "000", get)).toBeNull();
  });
  it("finds names with a dotless i in either case", async () => {
    expect(await findAccount("SIFIR BİR CENGO", "ADANA", client("sıfır bir cengo#adana"))).toEqual({ puuid: "p" });
    expect(await findAccount("kıss u darling", "kıss", client("Kiss u Darling#Kiss"))).toEqual({ puuid: "p" });
  });
  it("tells a client that can't say from a name nobody has", async () => {
    expect(await findAccount("a", "b", vi.fn().mockRejectedValue(new LcuError("x", 404)))).toBeNull();
    await expect(findAccount("a", "b", vi.fn().mockRejectedValue(new LcuError("x", 500)))).rejects.toThrow();
  });
});
