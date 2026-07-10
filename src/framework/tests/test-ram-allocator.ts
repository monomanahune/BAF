import type { NS } from "@ns";
import { allocateRam, getRamBudgetTotal, createRamBudget } from "../scheduler/ram-allocator";

export async function main(ns: NS): Promise<void> {
  runRamAllocatorRegressionTest();
  ns.tprint("RAM allocator regression test passed.");
}

function runRamAllocatorRegressionTest(): void {
  const fakeNs = createRamAllocatorNs();

  const allocation = allocateRam(
    fakeNs,
    {
      moneyRatio: 0.5,
      xpRatio: 0.25,
      shareRatio: 0.25,
      homeReservedRam: 16,
    },
    ["managed.js"]
  );

  const moneyTotal = getRamBudgetTotal(createRamBudget(allocation.money));
  const xpTotal = getRamBudgetTotal(createRamBudget(allocation.xp));
  const shareTotal = getRamBudgetTotal(createRamBudget(allocation.share));

  if (moneyTotal !== 94) {
    throw new Error(`Expected 94GB money allocation, got ${moneyTotal}.`);
  }

  if (xpTotal !== 47) {
    throw new Error(`Expected 47GB XP allocation, got ${xpTotal}.`);
  }

  if (shareTotal !== 47) {
    throw new Error(`Expected 47GB share allocation, got ${shareTotal}.`);
  }

  if (allocation.money[0]?.host !== "alpha") {
    throw new Error("Expected largest non-home slice to be allocated first.");
  }

  if (allocation.xp.length !== 3 || allocation.share.length !== 3) {
    throw new Error("Expected XP and Share allocations to span all available slices.");
  }
}

function createRamAllocatorNs(): NS {
  const maxRam: Record<string, number> = {
    home: 64,
    alpha: 100,
    beta: 50,
  };

  const usedRam: Record<string, number> = {
    home: 10,
    alpha: 20,
    beta: 0,
  };

  return {
    scan: (host: string) => {
      if (host === "home") return ["alpha", "beta"];
      return [];
    },
    hasRootAccess: () => true,
    getServerMaxRam: (host: string) => maxRam[host] ?? 0,
    getServerUsedRam: (host: string) => usedRam[host] ?? 0,
    ps: (host: string) => {
      if (host === "alpha") {
        return [{ filename: "managed.js", threads: 2, args: [], pid: 1 }];
      }

      return [];
    },
    getScriptRam: (script: string) => {
      if (script === "managed.js") return 10;
      return 1;
    },
  } as unknown as NS;
}
