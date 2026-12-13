import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { AccountSession, ACCOUNT_KEY } from "../lib/persistence";
import { useSavedSimulation } from "../hooks/use-saved-simulation";
import { buy, initialState, moveSavings, sell, unrealized } from "../lib/sim";

function memoryStorage(raw: string | null = null) {
  let value = raw;
  return { getItem: vi.fn(() => value), setItem: vi.fn((_key: string, next: string) => { value = next; }) };
}
function progressed() {
  const start = initialState();
  start.prices["TECH"] = 100;
  const bought = buy(start, "TECH", 10); if (!bought.ok) throw new Error();
  bought.state.prices["TECH"] = 120;
  const sold = sell(bought.state, "TECH", 5); if (!sold.ok) throw new Error();
  const saved = moveSavings(sold.state, 500); if (!saved.ok) throw new Error();
  saved.state.savingsGoal = 6000;
  return saved.state;
}

describe("automatic account persistence", () => {
  it("initializes and saves ₱10,000 only when the account is missing", () => {
    const storage = memoryStorage();
    const account = new AccountSession(() => storage);
    expect(account.state?.cash).toBe(10000);
    expect(storage.setItem).toHaveBeenCalledWith(ACCOUNT_KEY, JSON.stringify(initialState()));
  });
  it("loads every saved field and P&L without writing default data", () => {
    const expected = progressed();
    const storage = memoryStorage(JSON.stringify(expected));
    const account = new AccountSession(() => storage);
    expect(account.state).toEqual(expected);
    expect(account.state?.cash).toBe(9100);
    expect(account.state?.holdings["TECH"]).toEqual({ qty: 5, avgCost: 100 });
    expect(account.state?.realized).toBe(100);
    expect(unrealized(account.state!)).toBe(100);
    expect(account.state?.savings).toBe(500);
    expect(account.state?.txs).toHaveLength(3);
    expect(storage.setItem).not.toHaveBeenCalled();
  });
  it("saves immediately after every successful trade and savings transfer", () => {
    const storage = memoryStorage();
    const account = new AccountSession(() => storage);
    for (const change of [
      () => buy(account.state!, "PHBD", 10),
      () => sell(account.state!, "PHBD", 5),
      () => moveSavings(account.state!, 500),
      () => moveSavings(account.state!, -100),
    ]) {
      const result = change(); if (!result.ok) throw new Error();
      account.update(result.state);
      expect(JSON.parse(storage.getItem()!)).toEqual(result.state);
    }
    expect(new AccountSession(() => storage).state).toEqual(account.state);
  });
  it("does not treat an existing zero balance as a missing account", () => {
    const expected = { ...progressed(), cash: 0 };
    const storage = memoryStorage(JSON.stringify(expected));
    expect(new AccountSession(() => storage).state).toEqual(expected);
    expect(storage.setItem).not.toHaveBeenCalled();
  });
  it.each(["not JSON", "null", "{}", JSON.stringify({ ...initialState(), cash: null })])("preserves unreadable existing data: %s", (raw) => {
    const storage = memoryStorage(raw);
    const account = new AccountSession(() => storage);
    expect(account.state).toBeNull();
    expect(account.warning).toContain("existing data has not been changed");
    account.update(initialState());
    account.save();
    expect(storage.getItem()).toBe(raw);
    expect(storage.setItem).not.toHaveBeenCalled();
  });
  it("warns on unavailable storage and never overwrites an unread account", () => {
    const storage = memoryStorage(JSON.stringify(progressed()));
    storage.getItem.mockImplementation(() => { throw new Error("denied"); });
    const account = new AccountSession(() => storage);
    expect(account.warning).toContain("no new account was created");
    expect(account.state).toBeNull();
    account.update(initialState());
    account.save();
    expect(storage.setItem).not.toHaveBeenCalled();
    const inaccessible = new AccountSession(() => { throw new Error("denied"); });
    expect(inaccessible.warning).toContain("unavailable");
  });
  it("keeps the previous save on write failure, warns, and retries the latest state", () => {
    const previous = progressed();
    const storage = memoryStorage(JSON.stringify(previous));
    const account = new AccountSession(() => storage);
    storage.setItem.mockImplementationOnce(() => { throw new Error("quota"); });
    const next = { ...previous, savingsGoal: 8000 };
    account.update(next);
    expect(account.warning).toContain("could not be saved");
    expect(JSON.parse(storage.getItem()!)).toEqual(previous);
    account.save();
    expect(account.warning).toBeNull();
    expect(JSON.parse(storage.getItem()!)).toEqual(next);
  });
  it("the UI loads before updating, saves synchronously, and restores after remount", () => {
    const expected = progressed();
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify(expected));
    const hook = renderHook(() => useSavedSimulation());
    expect(hook.result.current.state).toEqual(expected);
    const loaded = hook.result.current.state!;
    act(() => {
      hook.result.current.update((s) => ({ ...s, savingsGoal: 9000 }));
      expect(JSON.parse(localStorage.getItem(ACCOUNT_KEY)!).savingsGoal).toBe(9000);
    });
    hook.unmount();
    const reopened = renderHook(() => useSavedSimulation());
    expect(reopened.result.current.state).toEqual({ ...loaded, savingsGoal: 9000 });
    reopened.unmount();
    localStorage.removeItem(ACCOUNT_KEY);
  });
  it("persists simulated price updates and flushes the latest account when leaving", () => {
    vi.useFakeTimers();
    const expected = progressed();
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify(expected));
    const write = vi.spyOn(Storage.prototype, "setItem");
    const hook = renderHook(() => useSavedSimulation());
    try {
      expect(write).not.toHaveBeenCalled();
      act(() => { vi.advanceTimersByTime(3000); });
      expect(write).toHaveBeenCalledTimes(1);
      expect(JSON.parse(localStorage.getItem(ACCOUNT_KEY)!)).toEqual(hook.result.current.state);
      expect(hook.result.current.state?.txs).toEqual(expected.txs);
      act(() => { window.dispatchEvent(new Event("pagehide")); });
      expect(write).toHaveBeenCalledTimes(2);
    } finally {
      hook.unmount();
      write.mockRestore();
      localStorage.removeItem(ACCOUNT_KEY);
      vi.useRealTimers();
    }
  });
});
