import type { NS } from "@ns";
import type { ExecutionRequest } from "../core/execution-request";
import type { RamBudget } from "../scheduler/ram-allocator";
import { getRamBudgetTotal } from "../scheduler/ram-allocator";
import { executeRequest } from "../core/execution-engine";

export interface PrepareOptions {
  target: string;
  ramBudget: RamBudget;
  homeReservedRam: number;
  moneyThreshold?: number;
  securityThreshold?: number;
}

export type PrepareStatus = "prepared" | "weaken" | "grow" | "no_ram";

export interface PrepareEngineResult {
  readonly status: PrepareStatus;
  readonly plannedRam: number;
  readonly launchedRam: number;
  readonly plannedThreads: number;
  readonly launchedThreads: number;
  readonly plannedHosts: readonly string[];
  readonly activeHosts: readonly string[];
  readonly failedHosts: readonly { readonly host: string; readonly reason: string }[];
  readonly explanation: string;
}

export async function runPrepareEngine(
  ns: NS,
  options: PrepareOptions
): Promise<PrepareStatus> {
  return (await runPrepareEngineDetailed(ns, options)).status;
}

export async function runPrepareEngineDetailed(
  ns: NS,
  options: PrepareOptions
): Promise<PrepareEngineResult> {
  const target = options.target;
  const moneyThreshold = options.moneyThreshold ?? 0.95;
  const securityThreshold = options.securityThreshold ?? 1;

  const money = ns.getServerMoneyAvailable(target);
  const maxMoney = ns.getServerMaxMoney(target);
  const moneyRatio = money / Math.max(maxMoney, 1);

  const sec = ns.getServerSecurityLevel(target);
  const minSec = ns.getServerMinSecurityLevel(target);
  const secDelta = sec - minSec;

  if (moneyRatio >= moneyThreshold && secDelta <= securityThreshold) {
    ns.print(`[PREP] ${target} already prepared.`);
    return prepareResult("prepared", 0, 0, 0, 0, [], [], [], `${target} is already prepared.`);
  }

  if (secDelta > securityThreshold) {
    return await runWeakenWave(ns, options, secDelta);
  }

  return await runGrowWave(ns, options, moneyRatio);
}

async function runWeakenWave(
  ns: NS,
  options: PrepareOptions,
  secDelta: number
): Promise<PrepareEngineResult> {
  const script = "weaken-once.js";
  const scriptRam = ns.getScriptRam(script, "home");
  if (scriptRam <= 0) return prepareResult("no_ram", 0, 0, 0, 0, [], [], [], `RAM cost for ${script} is unavailable.`);

  const weakenPerThread = ns.weakenAnalyze(1);
  const neededThreads = Math.ceil(secDelta / Math.max(weakenPerThread, 0.0001));
  const budgetThreads = Math.floor(getRamBudgetTotal(options.ramBudget) / scriptRam);
  const threads = Math.min(neededThreads, budgetThreads);

  if (threads <= 0) return prepareResult("no_ram", 0, 0, 0, 0, [], [], [], "No RAM is available for the required weaken wave.");

  ns.tprint(
    `[PREP][WEAKEN] ${options.target} secDelta=${secDelta.toFixed(2)} ` +
      `threads=${threads}/${neededThreads}`
  );

  const request: ExecutionRequest = {
    role: "money",
    script,
    threads,
    args: [options.target, 0],
    priority: 100,
  };

  const result = await executeRequest(ns, request, {
    homeReservedRam: options.homeReservedRam,
    ramBudget: options.ramBudget,
  });

  return prepareResult(
    result.launchedThreads > 0 ? "weaken" : "no_ram",
    result.plannedRam,
    result.launchedRam,
    result.plannedThreads,
    result.launchedThreads,
    result.plannedHosts,
    result.launchedHosts,
    result.failedHosts,
    `Weaken wave planned ${result.plannedThreads}/${neededThreads} required thread(s).`
  );
}

async function runGrowWave(
  ns: NS,
  options: PrepareOptions,
  moneyRatio: number
): Promise<PrepareEngineResult> {
  const script = "grow-once.js";
  const scriptRam = ns.getScriptRam(script, "home");
  if (scriptRam <= 0) return prepareResult("no_ram", 0, 0, 0, 0, [], [], [], `RAM cost for ${script} is unavailable.`);

  const targetMultiplier = Math.max(1.01, 1 / Math.max(moneyRatio, 0.0001));
  const neededThreads = Math.ceil(ns.growthAnalyze(options.target, targetMultiplier));
  const budgetThreads = Math.floor(getRamBudgetTotal(options.ramBudget) / scriptRam);
  const threads = Math.min(neededThreads, budgetThreads);

  if (threads <= 0) return prepareResult("no_ram", 0, 0, 0, 0, [], [], [], "No RAM is available for the required grow wave.");

  ns.tprint(
    `[PREP][GROW] ${options.target} money=${ns.format.percent(moneyRatio)} ` +
      `x${targetMultiplier.toFixed(2)} threads=${threads}/${neededThreads}`
  );

  const request: ExecutionRequest = {
    role: "money",
    script,
    threads,
    args: [options.target, 0],
    priority: 100,
  };

  const result = await executeRequest(ns, request, {
    homeReservedRam: options.homeReservedRam,
    ramBudget: options.ramBudget,
  });

  return prepareResult(
    result.launchedThreads > 0 ? "grow" : "no_ram",
    result.plannedRam,
    result.launchedRam,
    result.plannedThreads,
    result.launchedThreads,
    result.plannedHosts,
    result.launchedHosts,
    result.failedHosts,
    `Grow wave planned ${result.plannedThreads}/${neededThreads} required thread(s).`
  );
}

function prepareResult(
  status: PrepareStatus,
  plannedRam: number,
  launchedRam: number,
  plannedThreads: number,
  launchedThreads: number,
  plannedHosts: readonly string[],
  activeHosts: readonly string[],
  failedHosts: readonly { readonly host: string; readonly reason: string }[],
  explanation: string
): PrepareEngineResult {
  return Object.freeze({
    status,
    plannedRam,
    launchedRam,
    plannedThreads,
    launchedThreads,
    plannedHosts: Object.freeze([...plannedHosts]),
    activeHosts: Object.freeze([...activeHosts]),
    failedHosts: Object.freeze([...failedHosts]),
    explanation,
  });
}

export function isPreparedForBatch(
  ns: NS,
  target: string,
  moneyThreshold = 0.95,
  securityThreshold = 1
): boolean {
  const money = ns.getServerMoneyAvailable(target);
  const maxMoney = ns.getServerMaxMoney(target);
  const moneyRatio = money / Math.max(maxMoney, 1);

  const sec = ns.getServerSecurityLevel(target);
  const minSec = ns.getServerMinSecurityLevel(target);

  return moneyRatio >= moneyThreshold && sec <= minSec + securityThreshold;
}
