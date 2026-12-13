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
