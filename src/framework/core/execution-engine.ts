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
  plannedThreads: number;
  launchedThreads: number;
  plannedRam: number;
  launchedRam: number;
  plannedHosts: readonly string[];
  launchedHosts: readonly string[];
  failedHosts: readonly { readonly host: string; readonly reason: string }[];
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
  const plannedHosts = uniqueHosts(plan.requests.flatMap((item) => item.allocations));
  const launchedHosts = new Set<string>();
  const failedHosts: { host: string; reason: string }[] = [];
  const plannedRam = plan.requests.reduce((total, item) =>
    total + item.allocations.reduce((sum, allocation) =>
      sum + allocation.threads * ns.getScriptRam(item.request.script, "home"), 0), 0);

  for (const item of plan.requests) {
    requestedThreads += item.request.threads;
  }

  for (const item of plan.requests) {
    const missing = requestFiles(item.request).filter((file) => !ns.fileExists(file, "home"));
    if (missing.length > 0) {
      ns.tprint(`[EXEC][ERROR] Missing execution file(s): ${missing.join(", ")}`);
      return {
        requestedThreads,
        plannedThreads: requestedThreads,
        launchedThreads,
        plannedRam,
        launchedRam: 0,
        plannedHosts,
        launchedHosts: Object.freeze([]),
        failedHosts: Object.freeze([{ host: "home", reason: `Missing execution file(s): ${missing.join(", ")}.` }]),
        success: false,
      };
    }
  }

  for (const item of plan.requests) {
    for (const allocation of item.allocations) {
      try {
        const copied = await ns.scp([...requestFiles(item.request)], allocation.host, "home");
        if (!copied) {
          failedHosts.push({ host: allocation.host, reason: `Failed to deploy ${item.request.script}.` });
          for (const launchedPid of launchedPids) ns.kill(launchedPid);
          return executionResult(requestedThreads, requestedThreads, 0, plannedRam, 0, plannedHosts, [], failedHosts, false);
        }

        const pid = ns.exec(
          item.request.script,
          allocation.host,
          allocation.threads,
          ...item.request.args
        );

        if (pid === 0) {
          failedHosts.push({ host: allocation.host, reason: `Failed to launch ${item.request.script}.` });
          for (const launchedPid of launchedPids) ns.kill(launchedPid);
          return executionResult(requestedThreads, requestedThreads, 0, plannedRam, 0, plannedHosts, [], failedHosts, false);
        }

        launchedPids.push(pid);
        launchedThreads += allocation.threads;
        launchedHosts.add(allocation.host);
      } catch (error) {
        failedHosts.push({
          host: allocation.host,
          reason: error instanceof Error ? error.message : String(error),
        });
        for (const launchedPid of launchedPids) ns.kill(launchedPid);
        return executionResult(requestedThreads, requestedThreads, 0, plannedRam, 0, plannedHosts, [], failedHosts, false);
      }
    }
  }

  return executionResult(
    requestedThreads,
    requestedThreads,
    launchedThreads,
    plannedRam,
    plannedRam,
    plannedHosts,
    [...launchedHosts],
    failedHosts,
    launchedThreads === requestedThreads
  );
}

export async function executeRequest(
  ns: NS,
  request: ExecutionRequest,
  options: ExecutionOptions
): Promise<ExecutionResult> {
  const scriptRam = ns.getScriptRam(request.script, "home");

  if (scriptRam <= 0) {
    ns.tprint(`[EXEC][ERROR] Invalid RAM for ${request.script}`);
    return executionResult(request.threads, 0, 0, 0, 0, [], [], [{ host: "home", reason: `Invalid RAM for ${request.script}.` }], false);
  }

  const missing = requestFiles(request).filter((file) => !ns.fileExists(file, "home"));
  if (missing.length > 0) {
    ns.tprint(`[EXEC][ERROR] Missing execution file(s): ${missing.join(", ")}`);
    return executionResult(request.threads, 0, 0, 0, 0, [], [], [{ host: "home", reason: `Missing execution file(s): ${missing.join(", ")}.` }], false);
  }
  const schedule = scheduleThreads(ns, {
    script: request.script,
    requestedThreads: request.threads,
    homeReservedRam: options.homeReservedRam,
    includeHome: true,
    ramBudget: options.ramBudget,
  });
  const plannedHosts = uniqueHosts(schedule.allocations);
  const launchedHosts = new Set<string>();
  const failedHosts: { host: string; reason: string }[] = [];
  let launched = 0;

  for (const allocation of schedule.allocations) {
    try {
      const copied = await ns.scp([...requestFiles(request)], allocation.host, "home");
      if (!copied) {
        failedHosts.push({ host: allocation.host, reason: `Failed to deploy ${request.script}.` });
        continue;
      }
      const pid = ns.exec(request.script, allocation.host, allocation.threads, ...request.args);
      if (pid === 0) {
        failedHosts.push({ host: allocation.host, reason: `Failed to launch ${request.script} x${allocation.threads}.` });
        continue;
      }
      launched += allocation.threads;
      launchedHosts.add(allocation.host);
    } catch (error) {
      failedHosts.push({
        host: allocation.host,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return executionResult(
    request.threads,
    schedule.allocatedThreads,
    launched,
    schedule.allocatedThreads * scriptRam,
    launched * scriptRam,
    plannedHosts,
    [...launchedHosts],
    failedHosts,
    launched === request.threads
  );
}

function requestFiles(request: ExecutionRequest): readonly string[] {
  return Object.freeze([...new Set([request.script, ...(request.dependencies ?? [])])]);
}

function uniqueHosts(allocations: readonly ThreadAllocation[]): readonly string[] {
  return Object.freeze([...new Set(allocations.map((allocation) => allocation.host))].sort(compareHosts));
}

function compareHosts(a: string, b: string): number {
  if (a === "home") return 1;
  if (b === "home") return -1;
  return a.localeCompare(b);
}

function executionResult(
  requestedThreads: number,
  plannedThreads: number,
  launchedThreads: number,
  plannedRam: number,
  launchedRam: number,
  plannedHosts: readonly string[],
  launchedHosts: readonly string[],
  failedHosts: readonly { readonly host: string; readonly reason: string }[],
  success: boolean
): ExecutionResult {
  return Object.freeze({
    requestedThreads,
    plannedThreads,
    launchedThreads,
    plannedRam,
    launchedRam,
    plannedHosts: Object.freeze([...plannedHosts].sort(compareHosts)),
    launchedHosts: Object.freeze([...launchedHosts].sort(compareHosts)),
    failedHosts: Object.freeze([...failedHosts]
      .map((failure) => Object.freeze({ ...failure }))
      .sort((a, b) => compareHosts(a.host, b.host) || a.reason.localeCompare(b.reason))),
    success,
  });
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

export function stopScriptsOnHost(ns: NS, host: string, scripts: readonly string[]): void {
  for (const process of ns.ps(host)) {
    if (scripts.includes(process.filename)) ns.kill(process.pid);
  }
}
