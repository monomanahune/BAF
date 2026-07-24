import type { NS } from "@ns";
import { executeRequest } from "../core/execution-engine";
import { getRootedServers } from "../common/network";
import { createRamBudget } from "../scheduler/ram-allocator";

export interface OptionalRuntimeRequest {
  readonly script: string;
  readonly dependencies?: readonly string[];
  readonly args: readonly (string | number | boolean)[];
  readonly homeReservedRam: number;
  readonly allowExternalHosts?: boolean;
  readonly reclaimableScripts?: readonly string[];
  readonly explanation: string;
}

export interface OptionalRuntimeResult {
  readonly script: string;
  readonly status: "running" | "launched" | "reclaim-required" | "unavailable" | "failed";
  readonly ramCost: number;
  readonly host: string | null;
  readonly explanation: string;
}

export async function ensureOptionalRuntime(
  ns: NS,
  request: OptionalRuntimeRequest
): Promise<OptionalRuntimeResult> {
  const running = getRootedServers(ns)
    .sort((a, b) => a.localeCompare(b))
    .find((host) => ns.ps(host).some((process) =>
      process.filename === request.script && sameArgs(process.args, request.args)
    ));
  const ramCost = ns.getScriptRam(request.script, "home");

  if (running) {
    return result(request.script, "running", ramCost, running, `${request.script} is already running on ${running}.`);
  }
  if (!ns.fileExists(request.script, "home") || ramCost <= 0) {
    return result(request.script, "unavailable", ramCost, null, `${request.script} is missing or has unknown RAM cost.`);
  }
  const eligible = getRootedServers(ns)
    .filter((host) => request.allowExternalHosts === true || host === "home")
    .map((host) => ({
      host,
      available: Math.max(0, ns.getServerMaxRam(host) - ns.getServerUsedRam(host) - (host === "home" ? request.homeReservedRam : 0)),
      reclaimable: reclaimableRam(ns, host, request.reclaimableScripts ?? []),
    }))
    .sort((a, b) => b.available - a.available || a.host.localeCompare(b.host));
  const largest = eligible[0] ?? { host: "none", available: 0 };
  if (largest.available < ramCost) {
    const reclaimCandidate = eligible
      .filter((entry) => entry.available + entry.reclaimable >= ramCost)
      .sort((a, b) =>
        a.reclaimable - b.reclaimable ||
        b.available - a.available ||
        a.host.localeCompare(b.host)
      )[0];
    if (reclaimCandidate) {
      return result(
        request.script,
        "reclaim-required",
        ramCost,
        reclaimCandidate.host,
        `${request.script} can run on ${reclaimCandidate.host} after reclaiming ${reclaimCandidate.reclaimable}GB of managed tactical RAM.`
      );
    }
    return result(
      request.script,
      "unavailable",
      ramCost,
      null,
      `${request.script} requires ${ramCost}GB on one rooted host; the largest eligible free slice is ${largest.available}GB on ${largest.host}.`
    );
  }

  const execution = await executeRequest(ns, {
    role: "share",
    script: request.script,
    dependencies: request.dependencies,
    threads: 1,
    args: [...request.args],
    priority: 100,
  }, {
    homeReservedRam: request.homeReservedRam,
    ramBudget: request.allowExternalHosts === true
      ? createRamBudget(eligible.map((entry) => ({ host: entry.host, ram: entry.available })))
      : createRamBudget([{ host: "home", ram: largest.available }]),
  });
  const launchedHost = getRootedServers(ns)
    .sort((a, b) => a.localeCompare(b))
    .find((host) => ns.ps(host).some((process) =>
      process.filename === request.script && sameArgs(process.args, request.args)
    )) ?? null;
  return result(
    request.script,
    execution.launchedThreads === 1 ? "launched" : "failed",
    ramCost,
    launchedHost,
    execution.launchedThreads === 1 ? request.explanation : `Failed to launch ${request.script}.`
  );
}

function reclaimableRam(ns: NS, host: string, scripts: readonly string[]): number {
  return ns.ps(host)
    .filter((process) => scripts.includes(process.filename))
    .reduce((total, process) =>
      total + ns.getScriptRam(process.filename, host) * process.threads, 0);
}

function sameArgs(
  left: readonly (string | number | boolean)[],
  right: readonly (string | number | boolean)[]
): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function result(
  script: string,
  status: OptionalRuntimeResult["status"],
  ramCost: number,
  host: string | null,
  explanation: string
): OptionalRuntimeResult {
  return Object.freeze({ script, status, ramCost, host, explanation });
}
