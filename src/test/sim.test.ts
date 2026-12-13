import { describe, it, expect } from "vitest";
import { initialState, buy, sell, moveSavings, portfolioValue } from "../lib/sim";

describe("simulator", () => {
  it("starts with ₱10,000 virtual balance", () => {
    expect(initialState().cash).toBe(10000);
  });
  it("blocks buying beyond balance", () => {
    const s = initialState(); s.prices["TECH"] = 200;
    expect(buy(s, "TECH", 51).ok).toBe(false);
  });
  it("computes realized profit on sell", () => {
    const s = initialState(); s.prices["TECH"] = 100;
    const b = buy(s, "TECH", 10); if (!b.ok) throw new Error();
    b.state.prices["TECH"] = 120;
    const r = sell(b.state, "TECH", 5); if (!r.ok) throw new Error();
    expect(r.state.realized).toBe(100);
    expect(r.state.cash).toBe(9600);
    expect(portfolioValue(r.state)).toBe(10200);
  });
  it("moves money into savings and back", () => {
    const r = moveSavings(initialState(), 3000); if (!r.ok) throw new Error();
    expect(r.state.cash).toBe(7000);
    expect(moveSavings(r.state, -4000).ok).toBe(false);
  });
});

import { maxQty, parseQty } from "../lib/sim";
describe("buy fixes", () => {
  it("buys max quantity even after price moves up slightly", () => {
    const s = initialState(); s.prices["GOLD"] = 3150;
    s.prices["GOLD"] = 3151.37;
    const r = buy(s, "GOLD", maxQty(s, "GOLD"));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state.cash).toBeGreaterThanOrEqual(0);
  });
  it("deducts quantity × price and records the trade", () => {
    const s = initialState(); s.prices["PHBD"] = 102;
    const r = buy(s, "PHBD", 10); if (!r.ok) throw new Error();
    expect(r.state.cash).toBe(8980);
    expect(r.state.holdings["PHBD"]?.qty).toBe(10);
    expect(r.state.txs[0]?.amount).toBe(1020);
  });
  it("reads quantities typed with commas", () => {
    expect(parseQty("1,000")).toBe(1000);
  });
});
