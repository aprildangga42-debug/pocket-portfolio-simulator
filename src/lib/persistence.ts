import { z } from "zod";
import { initialState, type State } from "./sim";

export const ACCOUNT_KEY = "gptapril2-state";
const finite = z.number().finite();
const nonnegative = finite.nonnegative();
const stateSchema = z.object({
  cash: nonnegative, savings: nonnegative, savingsGoal: nonnegative,
  holdings: z.record(z.string(), z.object({ qty: nonnegative, avgCost: nonnegative }).passthrough()),
  prices: z.record(z.string(), finite.positive()),
  realized: finite,
  txs: z.array(z.object({
    id: z.string(), time: finite, kind: z.enum(["buy", "sell", "save", "withdraw", "reset"]),
    symbol: z.string().optional(), qty: finite.optional(), price: finite.optional(),
    amount: nonnegative, pnl: finite.optional(),
  }).passthrough()),
}).passthrough();

type StorageAccess = Pick<Storage, "getItem" | "setItem">;

/** One loaded account; failed reads never authorize writes over an unknown save. */
export class AccountSession {
  state: State | null = null;
  warning: string | null = null;
  private storage: StorageAccess | null = null;
  private writable = false;

  constructor(access: () => StorageAccess) {
    let raw: string | null;
    try {
      this.storage = access();
      raw = this.storage.getItem(ACCOUNT_KEY);
    } catch {
      this.warning = "Browser storage is unavailable. Saved progress could not be checked, so no new account was created. Enable browser storage and reopen the app in the original browser. Progress cannot be saved while storage is unavailable.";
      return;
    }
    if (raw === null) {
      this.state = initialState();
      this.writable = true;
      this.save();
      return;
    }
    try {
      const parsed: unknown = JSON.parse(raw);
      stateSchema.parse(parsed);
      // Preserve the original shape, including any additional fields in older saves.
      this.state = parsed as State;
      this.writable = true;
    } catch {
      this.warning = "Saved progress could not be read. Your existing data has not been changed. No new account was created. Try reopening in the original browser; do not clear its site data.";
    }
  }

  update(next: State) {
    if (!this.state) return;
    this.state = next;
    this.save();
  }

  save() {
    if (!this.writable || !this.storage || !this.state) return;
    try {
      this.storage.setItem(ACCOUNT_KEY, JSON.stringify(this.state));
      this.warning = null;
    } catch {
      this.warning = "Progress could not be saved in this browser. Your changes are only in this open session and may be lost when you leave. Enable browser storage or free space; saving will retry automatically. Do not clear site data.";
    }
  }
}