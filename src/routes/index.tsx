import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useSavedSimulation } from "@/hooks/use-saved-simulation";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import {
  ASSETS, BALANCED_TARGET, maxQty, parseQty, initialState, buy, sell, moveSavings, peso,
  portfolioValue, holdingsValue, unrealized, allocation, START_CASH, type State,
} from "@/lib/sim";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "GPTAPRIL 2.0 — Virtual Finance Dashboard" },
      { name: "description", content: "Private personal finance simulator with virtual money." },
      { property: "og:title", content: "GPTAPRIL 2.0" },
      { property: "og:description", content: "Private personal finance simulator with virtual money." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

type Tab = "home" | "invest" | "savings" | "history";

function Index() {
  const { state: s, loaded, warning, update } = useSavedSimulation();
  const [tab, setTab] = useState<Tab>("home");

  const apply = (change: (current: State) => ReturnType<typeof buy>, msg: string | ((next: State) => string)) => {
    update((current) => {
      const r = change(current);
      if (r.ok) { toast.success(typeof msg === "string" ? msg : msg(r.state)); return r.state; }
      toast.error(r.error);
      return current;
    });
  };

  if (!s) return <div className="dark min-h-screen bg-background text-foreground font-sans"><div className="mx-auto max-w-md px-5 pt-6"><h1 className="font-display text-xl font-bold">GPTAPRIL <span className="text-primary">2.0</span></h1><p role={loaded ? "alert" : "status"} className="mt-4 text-sm text-muted-foreground">{warning ?? "Loading saved progress…"}</p></div></div>;

  const total = portfolioValue(s);
  const totalPnl = total - START_CASH;

  return (
    <div className="dark min-h-screen bg-background text-foreground font-sans">
      <div className="mx-auto max-w-md pb-28">
        <header className="flex items-center justify-between px-5 pt-6">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Private · Virtual</p>
            <h1 className="font-display text-xl font-bold">GPTAPRIL <span className="text-primary">2.0</span></h1>
          </div>
          <span className="rounded-full border border-primary/40 px-3 py-1 text-xs text-primary">Balanced</span>
        </header>

        {warning && <div role="alert" className="mx-4 mt-4 rounded-xl border border-loss p-4 text-sm text-loss">{warning}</div>}
        {tab === "home" && <Home s={s} total={total} totalPnl={totalPnl} go={setTab} onReset={() => {
          if (confirm("Reset all simulation progress back to ₱10,000?")) { update(() => initialState()); toast("Simulation reset"); }
        }} />}
        {tab === "invest" && <Invest s={s} onBuy={(sym, q) => {
          // "max" is resolved against the latest price, since prices move between tapping Max and Buy.
          apply((current) => buy(current, sym, q === "max" ? maxQty(current, sym) : q),
            (next) => `Bought ${+(next.txs[0]?.qty ?? 0).toFixed(4)} ${sym}`);
        }}
          onSell={(sym, q) => apply((current) => sell(current, sym, q), `Sold ${q} ${sym}`)} />}
        {tab === "savings" && <Savings s={s} setGoal={(g) => update((current) => ({ ...current, savingsGoal: g }))}
          move={(a) => apply((current) => moveSavings(current, a), a > 0 ? `Saved ${peso(a)}` : `Withdrew ${peso(-a)}`)} />}
        {tab === "history" && <History s={s} />}
      </div>

      <nav className="fixed inset-x-0 bottom-0 border-t border-border bg-card/95 backdrop-blur">
        <div className="mx-auto grid max-w-md grid-cols-4">
          {(["home", "invest", "savings", "history"] as Tab[]).map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`py-4 text-sm capitalize ${tab === t ? "text-primary font-semibold" : "text-muted-foreground"}`}>
              {t}
            </button>
          ))}
        </div>
      </nav>
      <Toaster theme="dark" position="top-center" />
    </div>
  );
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`mx-4 mt-4 rounded-2xl border border-border bg-card p-5 ${className}`}>{children}</section>;
}
const Pnl = ({ v }: { v: number }) => (
  <span className={v >= 0 ? "text-gain" : "text-loss"}>{v >= 0 ? "+" : "−"}{peso(Math.abs(v))}</span>
);

function Home({ s, total, totalPnl, go, onReset }: { s: State; total: number; totalPnl: number; go: (t: Tab) => void; onReset: () => void }) {
  const alloc = allocation(s);
  return (
    <>
      <Card className="bg-hero">
        <p className="text-sm text-muted-foreground">Total portfolio value</p>
        <p className="font-display mt-1 text-4xl font-bold tabular-nums">{peso(total)}</p>
        <p className="mt-1 text-sm tabular-nums"><Pnl v={totalPnl} /> <span className="text-muted-foreground">all time</span></p>
        <div className="mt-5 grid grid-cols-3 gap-3 text-sm">
          <Stat label="Available" v={peso(s.cash)} />
          <Stat label="Invested" v={peso(holdingsValue(s))} />
          <Stat label="Savings" v={peso(s.savings)} />
        </div>
      </Card>
      <Card>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div><p className="text-muted-foreground">Unrealized P&L</p><p className="font-semibold tabular-nums"><Pnl v={unrealized(s)} /></p></div>
          <div><p className="text-muted-foreground">Realized P&L</p><p className="font-semibold tabular-nums"><Pnl v={s.realized} /></p></div>
        </div>
      </Card>
      <Card>
        <h2 className="font-display font-semibold">Balanced risk profile</h2>
        <p className="text-xs text-muted-foreground">Your mix vs. the balanced target</p>
        <div className="mt-4 space-y-3">
          {(Object.keys(BALANCED_TARGET) as (keyof typeof BALANCED_TARGET)[]).map((k) => {
            const cur = total > 0 ? alloc[k] / total : 0;
            return (
              <div key={k}>
                <div className="flex justify-between text-xs"><span className="capitalize">{k === "commodity" ? "Gold" : k === "equity" ? "Stocks" : k === "bond" ? "Bonds" : "Cash & savings"}</span>
                  <span className="text-muted-foreground tabular-nums">{(cur * 100).toFixed(0)}% / {BALANCED_TARGET[k] * 100}%</span></div>
                <div className="relative mt-1 h-2 rounded-full bg-muted">
                  <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.min(100, cur * 100)}%` }} />
                  <div className="absolute top-[-3px] h-3.5 w-0.5 bg-foreground" style={{ left: `${BALANCED_TARGET[k] * 100}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </Card>
      <div className="mx-4 mt-4 grid grid-cols-2 gap-3">
        <button onClick={() => go("invest")} className="rounded-xl bg-primary py-3 font-semibold text-primary-foreground">Trade</button>
        <button onClick={() => go("savings")} className="rounded-xl border border-border bg-card py-3 font-semibold">Save</button>
      </div>
      <button onClick={onReset} className="mx-auto mt-6 block text-xs text-muted-foreground underline">Reset simulation</button>
      <p className="mx-6 mt-4 text-center text-xs text-muted-foreground">Virtual money only. No real accounts, payments or live trading.</p>
    </>
  );
}
const Stat = ({ label, v }: { label: string; v: string }) => (
  <div className="min-w-0"><p className="text-xs text-muted-foreground">{label}</p><p className="truncate font-semibold tabular-nums">{v}</p></div>
);

function Invest({ s, onBuy, onSell }: { s: State; onBuy: (sym: string, q: number | "max") => void; onSell: (sym: string, q: number) => void }) {
  const [sel, setSel] = useState<string | null>(null);
  const [qty, setQty] = useState("1");
  const [isMax, setIsMax] = useState(false);
  const q = parseQty(qty);
  return (
    <>
      <Card><p className="text-sm text-muted-foreground">Available virtual balance</p><p className="font-display text-2xl font-bold tabular-nums">{peso(s.cash)}</p></Card>
      <div className="mx-4 mt-4 space-y-3">
        {ASSETS.map((a) => {
          const p = s.prices[a.symbol] ?? a.start;
          const chg = (p - a.start) / a.start;
          const h = s.holdings[a.symbol];
          const open = sel === a.symbol;
          return (
            <div key={a.symbol} className="rounded-2xl border border-border bg-card">
              <button onClick={() => { setSel(open ? null : a.symbol); setQty("1"); setIsMax(false); }} className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-3 p-4 text-left">
                <div className="min-w-0"><p className="font-semibold">{a.symbol}</p><p className="truncate text-xs text-muted-foreground">{a.name}{h ? ` · ${+h.qty.toFixed(4)} units` : ""}</p></div>
                <div className="text-right tabular-nums"><p className="font-semibold">{peso(p)}</p>
                  <p className={`text-xs ${chg >= 0 ? "text-gain" : "text-loss"}`}>{chg >= 0 ? "+" : ""}{(chg * 100).toFixed(2)}%</p></div>
              </button>
              {open && (
                <div className="border-t border-border p-4">
                  {h && <p className="mb-3 text-xs text-muted-foreground">Avg cost {peso(h.avgCost)} · P&L <Pnl v={(p - h.avgCost) * h.qty} /></p>}
                  <label className="text-xs text-muted-foreground" htmlFor={`q-${a.symbol}`}>Quantity</label>
                  <input id={`q-${a.symbol}`} inputMode="decimal" value={qty} onChange={(e) => { setQty(e.target.value); setIsMax(false); }}
                    className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-3 text-lg tabular-nums" />
                  <p className="mt-2 text-xs text-muted-foreground">Estimated: {peso((q || 0) * p)}</p>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <button onClick={() => { setQty(String(maxQty(s, a.symbol))); setIsMax(true); }} className="rounded-lg border border-border py-3 text-sm">Max</button>
                    <button onClick={() => { onBuy(a.symbol, isMax ? "max" : q); setIsMax(false); }} className="rounded-lg bg-gain py-3 text-sm font-semibold text-background">Buy</button>
                    <button onClick={() => onSell(a.symbol, q)} disabled={!h} className="rounded-lg bg-loss py-3 text-sm font-semibold text-background disabled:opacity-40">Sell</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="mx-6 mt-4 text-center text-xs text-muted-foreground">Simulated prices update every 3 seconds.</p>
    </>
  );
}

function Savings({ s, move, setGoal }: { s: State; move: (a: number) => void; setGoal: (g: number) => void }) {
  const [amt, setAmt] = useState("500");
  const [goal, setG] = useState(String(s.savingsGoal));
  const pct = s.savingsGoal > 0 ? Math.min(100, (s.savings / s.savingsGoal) * 100) : 0;
  const a = Number(amt) || 0;
  return (
    <>
      <Card>
        <p className="text-sm text-muted-foreground">Savings</p>
        <p className="font-display text-3xl font-bold tabular-nums">{peso(s.savings)}</p>
        <div className="mt-4 h-3 rounded-full bg-muted"><div className="h-3 rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
        <p className="mt-2 text-xs text-muted-foreground">{pct.toFixed(0)}% of {peso(s.savingsGoal)} goal</p>
      </Card>
      <Card>
        <label htmlFor="amt" className="text-xs text-muted-foreground">Amount</label>
        <input id="amt" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-3 text-lg tabular-nums" />
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button onClick={() => move(a)} className="rounded-lg bg-primary py-3 font-semibold text-primary-foreground">Add to savings</button>
          <button onClick={() => move(-a)} className="rounded-lg border border-border py-3 font-semibold">Withdraw</button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Available: {peso(s.cash)}</p>
      </Card>
      <Card>
        <label htmlFor="goal" className="text-xs text-muted-foreground">Savings goal</label>
        <div className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <input id="goal" inputMode="decimal" value={goal} onChange={(e) => setG(e.target.value)} className="w-full rounded-lg border border-input bg-background px-3 py-3 tabular-nums" />
          <button onClick={() => { const g = Number(goal); if (g > 0) { setGoal(g); toast.success("Goal updated"); } else toast.error("Enter a goal above 0"); }}
            className="rounded-lg border border-border px-4 font-semibold">Set</button>
        </div>
      </Card>
    </>
  );
}

function History({ s }: { s: State }) {
  const label = useMemo(() => ({ buy: "Bought", sell: "Sold", save: "Saved", withdraw: "Withdrew", reset: "Reset" }), []);
  if (s.txs.length === 0) return <Card><p className="text-center text-sm text-muted-foreground">No transactions yet. Make a trade or save some money.</p></Card>;
  return (
    <div className="mx-4 mt-4 divide-y divide-border rounded-2xl border border-border bg-card">
      {s.txs.map((t) => (
        <div key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 p-4 text-sm">
          <div className="min-w-0">
            <p className="font-semibold">{label[t.kind]} {t.symbol ? `${+(t.qty ?? 0).toFixed(4)} ${t.symbol}` : ""}</p>
            <p className="truncate text-xs text-muted-foreground">{new Date(t.time).toLocaleString("en-PH")}{t.price ? ` · @ ${peso(t.price)}` : ""}</p>
          </div>
          <div className="text-right tabular-nums">
            <p className="font-semibold">{t.kind === "buy" || t.kind === "save" ? "−" : "+"}{peso(t.amount)}</p>
            {t.pnl !== undefined && <p className="text-xs"><Pnl v={t.pnl} /></p>}
          </div>
        </div>
      ))}
    </div>
  );
}
