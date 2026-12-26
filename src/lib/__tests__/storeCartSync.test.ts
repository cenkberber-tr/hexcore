import { beforeEach, describe, expect, it } from "vitest";
import { useStoreCart } from "@/stores/storeCart";
import type { StoreItem } from "../store";

const item = (key: string, o: Partial<StoreItem> = {}) => ({ key, name: key, category: "CHAMPION", owned: false, prices: { IP: 450, RP: 260 }, ...o }) as StoreItem;
const sync = (...items: StoreItem[]) => useStoreCart.getState().sync(new Map(items.map((i) => [i.key, i])));

describe("the cart follows a newer catalogue", () => {
  beforeEach(() => {
    useStoreCart.getState().clear();
    useStoreCart.getState().toggle(item("a"), "A");
  });
  const line = () => useStoreCart.getState().lines.get("a");

  it("takes the new price", () => {
    sync(item("a", { prices: { IP: 225, RP: 260 } }));
    expect(line()).toMatchObject({ currency: "IP", price: 225 });
  });
  it("moves to the other currency when the first is gone", () => {
    sync(item("a", { prices: { RP: 260 } }));
    expect(line()).toMatchObject({ currency: "RP", price: 260 });
  });
  it("drops what is owned by now, and leaves the rest alone", () => {
    const before = useStoreCart.getState().lines;
    sync(item("a"), item("b"));
    expect(useStoreCart.getState().lines).toBe(before);
    sync(item("a", { owned: true }));
    expect(line()).toBeUndefined();
  });
});

it("empties the cart for another account, not for the same one coming back", () => {
  const cart = () => useStoreCart.getState();
  cart().clear();
  cart().toggle(item("a"), "A");
  cart().ownedBy("me");
  cart().ownedBy("me");
  expect(cart().lines.size).toBe(1);
  cart().ownedBy("other");
  expect(cart().lines.size).toBe(0);
});
