import type { NS } from "@ns";
import { getRootedServers } from "../common/network";

export type RamRole = "money" | "xp" | "share";

export interface RamSlice {
  host: string;
  ram: number;
}

export interface RamAllocation {
  money: RamSlice[];
  xp: RamSlice[];
  share: RamSlice[];
}

export interface RamBudget {
  slices: RamSlice[];
}

export interface RamPolicy {
  moneyRatio: number;
  xpRatio: number;
  shareRatio: number;
  homeReservedRam: number;
}

export function allocateRam(
  ns: NS,
  policy: RamPolicy,
  managedScripts: string[] = []
): RamAllocation {
  const slices = getAvailableRamSlices(ns, policy.homeReservedRam, managedScripts);

  return {
    money: allocateRoleSlices(slices, policy.moneyRatio),
    xp: allocateRoleSlices(slices, policy.xpRatio),
    share: allocateRoleSlices(slices, policy.shareRatio),
  };
}

export function createRamBudget(slices: RamSlice[]): RamBudget {
  return {
    slices: slices.map((slice) => ({ ...slice })),
  };
}

export function getRamBudgetTotal(budget: RamBudget): number {
  return budget.slices.reduce((sum, slice) => sum + slice.ram, 0);
}

export function mergeRamBudgets(...budgets: readonly RamBudget[]): RamBudget {
  const merged = new Map<string, number>();
  for (const budget of budgets) {
    for (const slice of budget.slices) {
      merged.set(slice.host, (merged.get(slice.host) ?? 0) + Math.max(0, slice.ram));
    }
  }
  return createRamBudget([...merged.entries()]
    .map(([host, ram]) => ({ host, ram }))
    .sort((a, b) => {
      if (a.host === "home") return 1;
      if (b.host === "home") return -1;
      return b.ram - a.ram || a.host.localeCompare(b.host);
    }));
}

function getAvailableRamSlices(
  ns: NS,
  homeReservedRam: number,
  managedScripts: string[]
): RamSlice[] {
  return getRootedServers(ns)
    .map((host) => {
      const max = ns.getServerMaxRam(host);
      const used = ns.getServerUsedRam(host);
      const managedUsed = getManagedUsedRam(ns, host, managedScripts);

      const nonManagedUsed = Math.max(0, used - managedUsed);
      const reserved = host === "home" ? homeReservedRam : 0;

      const ram = Math.max(0, max - nonManagedUsed - reserved);

      return { host, ram };
    })
    .filter((s) => s.ram > 0)
    .sort((a, b) => {
      if (a.host === "home") return 1;
      if (b.host === "home") return -1;
      return b.ram - a.ram;
    });
}

function getManagedUsedRam(ns: NS, host: string, managedScripts: string[]): number {
  let total = 0;

  for (const process of ns.ps(host)) {
    if (!managedScripts.includes(process.filename)) continue;

    const scriptRam = ns.getScriptRam(process.filename, host);
    total += scriptRam * process.threads;
  }

  return total;
}

function allocateRoleSlices(slices: RamSlice[], ratio: number): RamSlice[] {
  if (ratio <= 0) return [];

  return slices
    .map((slice) => ({
      host: slice.host,
      ram: slice.ram * ratio,
    }))
    .filter((slice) => slice.ram > 0);
}
