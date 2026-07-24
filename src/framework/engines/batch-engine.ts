import type { NS } from "@ns";
import type { RamBudget } from "../scheduler/ram-allocator";
import { getRamBudgetTotal } from "../scheduler/ram-allocator";
import {
  executeExecutionPlan,
  planExecutionRequests,
} from "../core/execution-engine";
import {
  createBatchExecutionRequests,
  planBatchTargetCapacity,
  type BatchTargetCapacityPlan,
} from "../common/batch-planning";

export interface BatchEngineOptions {
  target: string;
  ramBudget: RamBudget;
  homeReservedRam: number;
  requestedHackRatio: number;
  spacingMs: number;
  maxTotalHackRatio?: number;
  maxBatchGroups?: number;
}

export interface BatchEngineResult {
  readonly success: boolean;
  readonly batchGroups: number;
  readonly plannedRam: number;
  readonly launchedRam: number;
  readonly requestedThreads: number;
  readonly launchedThreads: number;
  readonly plannedHosts: readonly string[];
  readonly activeHosts: readonly string[];
  readonly failedHosts: readonly { readonly host: string; readonly reason: string }[];
  readonly explanation: string;
}

export async function runBatchEngine(
  ns: NS,
  options: BatchEngineOptions
): Promise<boolean> {
  const result = await runBatchEngineDetailed(ns, options);
  return result.success;
}

export async function runBatchEngineDetailed(
  ns: NS,
  options: BatchEngineOptions
): Promise<BatchEngineResult> {
  const batch = planBatchTargetCapacity(ns, options.target, {
    requestedHackRatio: options.requestedHackRatio,
    maximumTotalHackRatio: options.maxTotalHackRatio ?? 0.30,
    maximumSingleBatchRam: getRamBudgetTotal(options.ramBudget),
  });

  if (!batch) {
    ns.print(`[BATCH] No fitting batch for ${options.target}`);
    return batchResult(false, 0, 0, 0, 0, 0, [], [], [], `No fitting atomic batch for ${options.target}.`);
  }

  const { threads } = batch;
  const batchGroups = Math.min(
    Math.floor(getRamBudgetTotal(options.ramBudget) / batch.singleBatchRam),
    batch.maximumGroups,
    Math.max(1, Math.floor(options.maxBatchGroups ?? Number.POSITIVE_INFINITY))
  );

  if (batchGroups <= 0) {
    ns.print(`[BATCH] No batch group fits current safety constraints for ${options.target}`);
    return batchResult(false, 0, 0, 0, 0, 0, [], [], [], `No safe batch group count for ${options.target}.`);
  }

  ns.print(
    `[BATCH] ${options.target} ratio=${ns.format.percent(batch.actualHackRatio)} ` +
      `groups=${batchGroups} ` +
      `H=${threads.hackThreads} W1=${threads.weaken1Threads} ` +
      `G=${threads.growThreads} W2=${threads.weaken2Threads}`
  );

  const executionPlan = findFittingExecutionPlan(ns, options, batch, batchGroups);

  if (!executionPlan) {
    ns.print("[BATCH][WARN] Atomic batch plan does not fit allocated RAM.");
    return batchResult(false, 0, 0, 0, 0, 0, [], [], [], "Atomic batch plan does not fit allocated RAM.");
  }

  const result = await executeExecutionPlan(ns, executionPlan.plan);
  const plannedRam = batch.singleBatchRam * executionPlan.batchGroups;

  if (!result.success) {
    ns.print(
      `[BATCH][WARN] Atomic batch launch incomplete ` +
        `${result.launchedThreads}/${result.requestedThreads}`
    );
    return batchResult(
      false,
      executionPlan.batchGroups,
      plannedRam,
      0,
      result.requestedThreads,
      result.launchedThreads,
      result.plannedHosts,
      result.launchedHosts,
      result.failedHosts,
      "Atomic batch launch incomplete."
    );
  }

  return batchResult(
    true,
    executionPlan.batchGroups,
    plannedRam,
    plannedRam,
    result.requestedThreads,
    result.launchedThreads,
    result.plannedHosts,
    result.launchedHosts,
    result.failedHosts,
    `Launched ${executionPlan.batchGroups} atomic batch group(s) for ${options.target}.`
  );
}

function findFittingExecutionPlan(
  ns: NS,
  options: BatchEngineOptions,
  batch: BatchTargetCapacityPlan,
  maxBatchGroups: number
): { plan: NonNullable<ReturnType<typeof planExecutionRequests>>; batchGroups: number } | null {
  for (let batchGroups = maxBatchGroups; batchGroups >= 1; batchGroups--) {
    const requests = createBatchExecutionRequests(
      ns,
      batch,
      batchGroups,
      options.spacingMs
    );
    const plan = planExecutionRequests(ns, requests, {
      homeReservedRam: options.homeReservedRam,
      ramBudget: options.ramBudget,
    });

    if (plan) return { plan, batchGroups };
  }

  return null;
}

function batchResult(
  success: boolean,
  batchGroups: number,
  plannedRam: number,
  launchedRam: number,
  requestedThreads: number,
  launchedThreads: number,
  plannedHosts: readonly string[],
  activeHosts: readonly string[],
  failedHosts: readonly { readonly host: string; readonly reason: string }[],
  explanation: string
): BatchEngineResult {
  return Object.freeze({
    success,
    batchGroups,
    plannedRam,
    launchedRam,
    requestedThreads,
    launchedThreads,
    plannedHosts: Object.freeze([...plannedHosts]),
    activeHosts: Object.freeze([...activeHosts]),
    failedHosts: Object.freeze([...failedHosts]),
    explanation,
  });
}
