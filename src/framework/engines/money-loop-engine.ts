import type { NS } from "@ns";
import type { ExecutionRequest } from "../core/execution-request";
import type { RamBudget } from "../scheduler/ram-allocator";
import { getRamBudgetTotal } from "../scheduler/ram-allocator";
import { executeRequest } from "../core/execution-engine";
import type { ExecutionResult } from "../core/execution-engine";

export async function runMoneyLoopEngine(
  ns: NS,
  target: string,
  ramBudget: RamBudget,
  homeReservedRam: number
): Promise<boolean> {
  const result = await runMoneyLoopEngineDetailed(ns, target, ramBudget, homeReservedRam);
  return result.launchedThreads > 0;
}

export async function runMoneyLoopEngineDetailed(
  ns: NS,
  target: string,
  ramBudget: RamBudget,
  homeReservedRam: number
): Promise<ExecutionResult> {
  const script = "loop.js";
  const scriptRam = ns.getScriptRam(script, "home");

  if (scriptRam <= 0) return emptyExecutionResult();

  const threads = Math.floor(getRamBudgetTotal(ramBudget) / scriptRam);
  if (threads <= 0) return emptyExecutionResult();

  const request: ExecutionRequest = {
    role: "money",
    script,
    threads,
    args: [target],
    priority: 80,
  };

  return await executeRequest(ns, request, { homeReservedRam, ramBudget });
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
