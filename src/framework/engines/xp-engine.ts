import type { NS } from "@ns";
import type { RamBudget } from "../scheduler/ram-allocator";
import { getRamBudgetTotal } from "../scheduler/ram-allocator";
import type { ExecutionResult } from "../core/execution-engine";
import { executeRequest } from "../core/execution-engine";

export async function runXpEngine(
  ns: NS,
  target: string,
  ramBudget: RamBudget,
  homeReservedRam: number
): Promise<number> {
  return (await runXpEngineDetailed(ns, target, ramBudget, homeReservedRam)).launchedThreads;
}

export async function runXpEngineDetailed(
  ns: NS,
  target: string,
  ramBudget: RamBudget,
  homeReservedRam: number
): Promise<ExecutionResult> {
  const script = "farm-xp.js";
  const scriptRam = ns.getScriptRam(script, "home");
  const totalRam = getRamBudgetTotal(ramBudget);

  if (scriptRam <= 0 || totalRam <= 0) return emptyExecutionResult();

  const requestedThreads = Math.floor(totalRam / scriptRam);
  if (requestedThreads <= 0) return emptyExecutionResult();

  return await executeRequest(ns, {
    role: "xp",
    script,
    threads: requestedThreads,
    args: [target],
    priority: 100,
  }, { homeReservedRam, ramBudget });
}

function emptyExecutionResult(): ExecutionResult {
  return Object.freeze({
    requestedThreads: 0,
    plannedThreads: 0,
    launchedThreads: 0,
    plannedRam: 0,
    launchedRam: 0,
    plannedHosts: Object.freeze([]),
    launchedHosts: Object.freeze([]),
    failedHosts: Object.freeze([]),
    success: false,
  });
}
