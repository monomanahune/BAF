import type { NS } from "@ns";
import {
  allocateRam,
  createRamBudget,
  type RamBudget,
  type RamPolicy,
} from "../scheduler/ram-allocator";
import { stopScriptsEverywhere } from "../core/execution-engine";

export interface RuntimeRoleBudget {
  ram: number;
  budget: RamBudget;
}

export interface RuntimeAllocation {
  money: RuntimeRoleBudget;
  xp: RuntimeRoleBudget;
  share: RuntimeRoleBudget;
}

export function allocateRuntimeRam(
  ns: NS,
  policy: RamPolicy,
  managedScripts: string[]
): RuntimeAllocation {
  const allocation = allocateRam(ns, policy, managedScripts);

  return {
    money: {
      ram: sumRam(allocation.money),
      budget: createRamBudget(allocation.money),
    },
    xp: {
      ram: sumRam(allocation.xp),
      budget: createRamBudget(allocation.xp),
    },
    share: {
      ram: sumRam(allocation.share),
      budget: createRamBudget(allocation.share),
    },
  };
}

export function stopManagedRuntimeScripts(
  ns: NS,
  managedScripts: string[]
): void {
  stopScriptsEverywhere(ns, managedScripts);
}

function sumRam(slices: { ram: number }[]): number {
  return slices.reduce((sum, slice) => sum + slice.ram, 0);
}
