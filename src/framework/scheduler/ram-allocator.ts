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
  const totalRam = slices.reduce((sum, s) => sum + s.ram, 0);

  return {
    money: takeRam(slices, totalRam * policy.moneyRatio),
    xp: takeRam(slices, totalRam * policy.xpRatio),
    share: takeRam(slices, totalRam * policy.shareRatio),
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

function takeRam(slices: RamSlice[], budget: number): RamSlice[] {
  const result: RamSlice[] = [];
  let remaining = budget;

  for (const slice of slices) {
    if (remaining <= 0) break;

    const taken = Math.min(slice.ram, remaining);
    result.push({ host: slice.host, ram: taken });

    slice.ram -= taken;
    remaining -= taken;
  }

  return result;
}
