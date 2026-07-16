import type { NS } from "@ns";
import type { ExecutionRequest } from "./execution-request";
import type { RamBudget } from "../scheduler/ram-allocator";
import { createRamBudget } from "../scheduler/ram-allocator";
import type { ThreadAllocation } from "../scheduler/thread-scheduler";
import { scheduleThreads } from "../scheduler/thread-scheduler";
import { getRootedServers } from "../common/network";

export interface ExecutionOptions {
  homeReservedRam: number;
  ramBudget?: RamBudget;
  killRoleScripts?: string[];
}

export interface ExecutionResult {
  requestedThreads: number;
  launchedThreads: number;
  success: boolean;
}

export interface PlannedExecutionRequest {
  request: ExecutionRequest;
  allocations: ThreadAllocation[];
}

export interface ExecutionPlan {
  requests: PlannedExecutionRequest[];
}

export function planExecutionRequests(
  ns: NS,
  requests: ExecutionRequest[],
  options: ExecutionOptions
): ExecutionPlan | null {
  if (!options.ramBudget) {
    throw new Error("Atomic execution planning requires an explicit RAM budget.");
  }

  const planningBudget = createRamBudget(options.ramBudget.slices);
  const planned: PlannedExecutionRequest[] = [];

  for (const request of requests) {
    if (!ns.fileExists(request.script, "home")) {
      ns.tprint(`[EXEC][ERROR] Missing script ${request.script}`);
      return null;
    }

    const schedule = scheduleThreads(ns, {
      script: request.script,
      requestedThreads: request.threads,
      homeReservedRam: options.homeReservedRam,
      includeHome: true,
      ramBudget: planningBudget,
    });

    if (schedule.allocatedThreads !== request.threads) {
      return null;
    }

    planned.push({
      request,
      allocations: schedule.allocations,
    });
  }

  return { requests: planned };
}

export async function executeExecutionPlan(
  ns: NS,
  plan: ExecutionPlan
): Promise<ExecutionResult> {
  let requestedThreads = 0;
  let launchedThreads = 0;
  const launchedPids: number[] = [];

  for (const item of plan.requests) {
    requestedThreads += item.request.threads;
  }

  for (const item of plan.requests) {
    if (!ns.fileExists(item.request.script, "home")) {
      ns.tprint(`[EXEC][ERROR] Missing script ${item.request.script}`);
      return {
        requestedThreads,
        launchedThreads,
        success: false,
      };
    }
  }

  for (const item of plan.requests) {
    for (const allocation of item.allocations) {
      await ns.scp(item.request.script, allocation.host, "home");

      const pid = ns.exec(
        item.request.script,
        allocation.host,
        allocation.threads,
        ...item.request.args
      );

      if (pid === 0) {
        for (const launchedPid of launchedPids) {
          ns.kill(launchedPid);
        }
        return {
          requestedThreads,
          launchedThreads: 0,
          success: false,
        };
      }

      launchedPids.push(pid);
      launchedThreads += allocation.threads;
    }
  }

  return {
    requestedThreads,
    launchedThreads,
    success: launchedThreads === requestedThreads,
  };
}

export async function executeRequest(
  ns: NS,
  request: ExecutionRequest,
  options: ExecutionOptions
): Promise<ExecutionResult> {
  const scriptRam = ns.getScriptRam(request.script, "home");

  if (scriptRam <= 0) {
    ns.tprint(`[EXEC][ERROR] Invalid RAM for ${request.script}`);
    return {
      requestedThreads: request.threads,
      launchedThreads: 0,
      success: false,
    };
  }

  if (!ns.fileExists(request.script, "home")) {
    ns.tprint(`[EXEC][ERROR] Missing script ${request.script}`);
    return {
      requestedThreads: request.threads,
      launchedThreads: 0,
      success: false,
    };
  }

  let remaining = request.threads;
  let launched = 0;

  if (options.ramBudget) {
    for (const slice of options.ramBudget.slices) {
      if (remaining <= 0) break;

      const server = slice.host;
      await ns.scp(request.script, server, "home");

      const usableRam = Math.min(
        Math.max(0, slice.ram),
        getUsableRam(ns, server, options.homeReservedRam)
      );
      const possibleThreads = Math.floor(usableRam / scriptRam);
      const threads = Math.min(possibleThreads, remaining);

      if (threads <= 0) continue;

      const pid = ns.exec(request.script, server, threads, ...request.args);

      if (pid === 0) continue;

      const consumedRam = threads * scriptRam;
      slice.ram = Math.max(0, slice.ram - consumedRam);
      remaining -= threads;
      launched += threads;
    }
  } else {
    const servers = getRootedServers(ns).sort((a, b) => {
      if (a === "home") return 1;
      if (b === "home") return -1;
      return ns.getServerMaxRam(b) - ns.getServerMaxRam(a);
    });

    for (const server of servers) {
      if (remaining <= 0) break;

      await ns.scp(request.script, server, "home");

      const usableRam = getUsableRam(ns, server, options.homeReservedRam);
      const possibleThreads = Math.floor(usableRam / scriptRam);
      const threads = Math.min(possibleThreads, remaining);

      if (threads <= 0) continue;

      const pid = ns.exec(request.script, server, threads, ...request.args);

      if (pid === 0) continue;

      remaining -= threads;
      launched += threads;
    }
  }

  return {
    requestedThreads: request.threads,
    launchedThreads: launched,
    success: launched === request.threads,
  };
}

function getUsableRam(ns: NS, server: string, homeReservedRam: number): number {
  const maxRam = ns.getServerMaxRam(server);
  const usedRam = ns.getServerUsedRam(server);
  const reserved = server === "home" ? homeReservedRam : 0;

  return Math.max(0, maxRam - usedRam - reserved);
}

export function stopScriptsEverywhere(ns: NS, scripts: string[]): void {
  for (const server of getRootedServers(ns)) {
    for (const process of ns.ps(server)) {
      if (scripts.includes(process.filename)) {
        ns.kill(process.pid);
      }
    }
  }
}
