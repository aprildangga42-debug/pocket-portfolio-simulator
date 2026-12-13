export type AssetClass = "equity" | "bond" | "commodity";
export type Asset = { symbol: string; name: string; cls: AssetClass; start: number; vol: number };

export const ASSETS: Asset[] = [
  { symbol: "PSEI", name: "PH Index Fund", cls: "equity", start: 6500, vol: 0.006 },
  { symbol: "GLBL", name: "Global Equity ETF", cls: "equity", start: 420, vol: 0.008 },
  { symbol: "TECH", name: "Tech Growth Fund", cls: "equity", start: 185, vol: 0.015 },
  { symbol: "PHBD", name: "PH Bond Fund", cls: "bond", start: 102, vol: 0.0015 },
  { symbol: "GOLD", name: "Gold Tracker", cls: "commodity", start: 3150, vol: 0.004 },
];

export const START_CASH = 10000;
/** Balanced risk profile target allocation. */
export const BALANCED_TARGET: Record<AssetClass | "cash", number> = { equity: 0.5, bond: 0.3, commodity: 0.1, cash: 0.1 };

export type Holding = { qty: number; avgCost: number };
export type Tx = {
  id: string; time: number;
  kind: "buy" | "sell" | "save" | "withdraw" | "reset";
  symbol?: string; qty?: number; price?: number; amount: number; pnl?: number;
};
export type State = {
  cash: number; savings: number; savingsGoal: number;
  holdings: Record<string, Holding>; prices: Record<string, number>;
  realized: number; txs: Tx[];
};

export function initialState(): State {
  return {
    cash: START_CASH, savings: 0, savingsGoal: 5000, holdings: {}, realized: 0, txs: [],
    prices: Object.fromEntries(ASSETS.map((a) => [a.symbol, a.start])),
  };
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export type Result = { ok: true; state: State } | { ok: false; error: string };

export function buy(s: State, symbol: string, qty: number): Result {
  const price = s.prices[symbol];
  if (price === undefined) return { ok: false, error: "Unknown asset" };
  if (!(qty > 0)) return { ok: false, error: "Enter a quantity above 0" };
  let cost = r2(price * qty);
  // Allow sub-cent rounding differences (e.g. a "Max" buy) instead of rejecting them.
  if (cost > s.cash && cost - s.cash < 0.01) cost = s.cash;
  if (cost > s.cash) return { ok: false, error: "Not enough virtual balance" };
  const h = s.holdings[symbol] ?? { qty: 0, avgCost: 0 };
  const nq = h.qty + qty;
  const holding = { qty: nq, avgCost: (h.qty * h.avgCost + qty * price) / nq };
  return { ok: true, state: { ...s, cash: Math.max(0, r2(s.cash - cost)), holdings: { ...s.holdings, [symbol]: holding },
    txs: [{ id: newId(), time: Date.now(), kind: "buy", symbol, qty, price, amount: cost }, ...s.txs] } };
}

/** Largest quantity affordable at the current price (4 decimals). */
export function maxQty(s: State, symbol: string): number {
  const price = s.prices[symbol];
  if (!price || s.cash <= 0) return 0;
  return Math.floor((s.cash / price) * 10000) / 10000;
}

export const parseQty = (v: string) => Number(v.replace(/[,\s]/g, ""));

export function sell(s: State, symbol: string, qty: number): Result {
  const price = s.prices[symbol];
  const h = s.holdings[symbol];
  if (price === undefined) return { ok: false, error: "Unknown asset" };
  if (!(qty > 0)) return { ok: false, error: "Enter a quantity above 0" };
  if (!h || qty > h.qty + 1e-9) return { ok: false, error: "You don't hold that many units" };
  const proceeds = r2(price * qty);
  const pnl = r2((price - h.avgCost) * qty);
  const holdings = { ...s.holdings };
  const left = h.qty - qty;
  if (left <= 1e-9) delete holdings[symbol]; else holdings[symbol] = { qty: left, avgCost: h.avgCost };
  return { ok: true, state: { ...s, cash: r2(s.cash + proceeds), holdings, realized: r2(s.realized + pnl),
    txs: [{ id: newId(), time: Date.now(), kind: "sell", symbol, qty, price, amount: proceeds, pnl }, ...s.txs] } };
}

export function moveSavings(s: State, amount: number): Result {
  if (amount === 0 || !Number.isFinite(amount)) return { ok: false, error: "Enter an amount" };
  if (amount > 0 && amount > s.cash + 1e-9) return { ok: false, error: "Not enough virtual balance" };
  if (amount < 0 && -amount > s.savings + 1e-9) return { ok: false, error: "Not enough in savings" };
  return { ok: true, state: { ...s, cash: r2(s.cash - amount), savings: r2(s.savings + amount),
    txs: [{ id: newId(), time: Date.now(), kind: amount > 0 ? "save" : "withdraw", amount: Math.abs(r2(amount)) }, ...s.txs] } };
}

export function holdingsValue(s: State) {
  return Object.entries(s.holdings).reduce((t, [sym, h]) => t + h.qty * (s.prices[sym] ?? 0), 0);
}
export function unrealized(s: State) {
  return Object.entries(s.holdings).reduce((t, [sym, h]) => t + h.qty * ((s.prices[sym] ?? 0) - h.avgCost), 0);
}
export function portfolioValue(s: State) {
  return s.cash + s.savings + holdingsValue(s);
}
export function allocation(s: State): Record<AssetClass | "cash", number> {
  const out = { equity: 0, bond: 0, commodity: 0, cash: s.cash + s.savings };
  for (const [sym, h] of Object.entries(s.holdings)) {
    const a = ASSETS.find((x) => x.symbol === sym);
    if (a) out[a.cls] += h.qty * (s.prices[sym] ?? 0);
  }
  return out;
}

export function tick(s: State, rnd: () => number = Math.random): State {
  const prices: Record<string, number> = {};
  for (const a of ASSETS) {
    const p = s.prices[a.symbol] ?? a.start;
    const drift = 0.0002;
    const shock = (rnd() * 2 - 1) * a.vol;
    prices[a.symbol] = Math.max(0.01, r2(p * (1 + drift + shock)));
  }
  return { ...s, prices };
}

export const peso = (n: number) =>
  "₱" + n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
