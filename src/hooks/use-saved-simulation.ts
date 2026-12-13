import { useEffect, useRef, useState } from "react";
import { AccountSession } from "@/lib/persistence";
import { tick, type State } from "@/lib/sim";

export function useSavedSimulation() {
  const session = useRef<AccountSession | null>(null);
  const [state, setState] = useState<State | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const account = new AccountSession(() => window.localStorage);
    session.current = account;
    setState(account.state);
    setWarning(account.warning);
    setLoaded(true);
    const flush = () => { account.save(); setWarning(account.warning); };
    const hidden = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hidden);
    const timer = window.setInterval(() => {
      if (!account.state) return;
      account.update(tick(account.state));
      setState(account.state);
      setWarning(account.warning);
    }, 3000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hidden);
      account.save();
      session.current = null;
    };
  }, []);

  // Synchronous storage write BEFORE the transaction handler returns, not a later render effect.
  const update = (change: (current: State) => State) => {
    const account = session.current;
    if (!account?.state) return;
    account.update(change(account.state));
    setState(account.state);
    setWarning(account.warning);
  };
  return { state, warning, loaded, update };
}