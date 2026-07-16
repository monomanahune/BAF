import type { NS } from "@ns";
import { executeRequest } from "../core/execution-engine";
import { getRootedServers } from "../common/network";
import { createRamBudget } from "../scheduler/ram-allocator";

export interface OptionalRuntimeRequest {
  readonly script: string;
  readonly args: readonly (string | number | boolean)[];
  readonly homeReservedRam: number;
  readonly explanation: string;
}

export interface OptionalRuntimeResult {
  readonly script: string;
  readonly status: "running" | "launched" | "unavailable" | "failed";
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
  const homeAvailable = Math.max(
    0,
    ns.getServerMaxRam("home") - ns.getServerUsedRam("home") - request.homeReservedRam
  );
  if (homeAvailable < ramCost) {
    return result(
      request.script,
      "unavailable",
      ramCost,
      null,
      `${request.script} requires ${ramCost}GB on home; ${homeAvailable}GB is available after reserve.`
    );
  }

  const execution = await executeRequest(ns, {
    role: "share",
    script: request.script,
    threads: 1,
    args: [...request.args],
    priority: 100,
  }, {
    homeReservedRam: request.homeReservedRam,
    ramBudget: createRamBudget([{ host: "home", ram: homeAvailable }]),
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
