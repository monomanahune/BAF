import type { NS } from "@ns";
import type { RamBudget } from "./ram-allocator";
import { getRootedServers } from "../common/network";

export interface ThreadAllocation {
  host: string;
  threads: number;
}

export interface ThreadScheduleOptions {
  script: string;
  requestedThreads: number;
  homeReservedRam: number;
  includeHome?: boolean;
  ramBudget?: RamBudget;
}

export interface ThreadSchedule {
  requestedThreads: number;
  allocatedThreads: number;
  scriptRam: number;
  allocations: ThreadAllocation[];
}

export function scheduleThreads(
  ns: NS,
  options: ThreadScheduleOptions
): ThreadSchedule {
  const scriptRam = ns.getScriptRam(options.script, "home");

  if (scriptRam <= 0) {
    return {
      requestedThreads: options.requestedThreads,
      allocatedThreads: 0,
      scriptRam,
      allocations: [],
    };
  }

  let remaining = options.requestedThreads;
  let allocatedThreads = 0;

  const allocations: ThreadAllocation[] = [];

  if (options.ramBudget) {
    for (const slice of options.ramBudget.slices) {
      if (remaining <= 0) break;
      if (options.includeHome === false && slice.host === "home") continue;

      const freeRam = Math.min(
        Math.max(0, slice.ram),
        getFreeRam(ns, slice.host, options.homeReservedRam)
      );
      const possibleThreads = Math.floor(freeRam / scriptRam);
      const threads = Math.min(possibleThreads, remaining);

      if (threads <= 0) continue;

      allocations.push({ host: slice.host, threads });

      const consumedRam = threads * scriptRam;
      slice.ram = Math.max(0, slice.ram - consumedRam);
      remaining -= threads;
      allocatedThreads += threads;
    }
  } else {
    const servers = getRootedServers(ns)
      .filter((host) => options.includeHome !== false || host !== "home")
      .filter((host) => ns.getServerMaxRam(host) > 0)
      .sort((a, b) => {
        if (a === "home") return 1;
        if (b === "home") return -1;
        return getFreeRam(ns, b, options.homeReservedRam) -
          getFreeRam(ns, a, options.homeReservedRam);
      });

    for (const host of servers) {
      if (remaining <= 0) break;

      const freeRam = getFreeRam(ns, host, options.homeReservedRam);
      const possibleThreads = Math.floor(freeRam / scriptRam);
      const threads = Math.min(possibleThreads, remaining);

      if (threads <= 0) continue;

      allocations.push({ host, threads });

      remaining -= threads;
      allocatedThreads += threads;
    }
  }

  return {
    requestedThreads: options.requestedThreads,
    allocatedThreads,
    scriptRam,
    allocations,
  };
}

export function getMaxThreads(
  ns: NS,
  script: string,
  homeReservedRam: number,
  includeHome = true
): number {
  const scriptRam = ns.getScriptRam(script, "home");
  if (scriptRam <= 0) return 0;

  return getRootedServers(ns)
    .filter((host) => includeHome || host !== "home")
    .reduce((sum, host) => {
      const freeRam = getFreeRam(ns, host, homeReservedRam);
      return sum + Math.floor(freeRam / scriptRam);
    }, 0);
}

function getFreeRam(ns: NS, host: string, homeReservedRam: number): number {
  const maxRam = ns.getServerMaxRam(host);
  const usedRam = ns.getServerUsedRam(host);
  const reserved = host === "home" ? homeReservedRam : 0;

  return Math.max(0, maxRam - usedRam - reserved);
}
