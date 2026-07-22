import type { NS } from "@ns";
import type { ExecutionRequest } from "../core/execution-request";
import type { RamBudget } from "../scheduler/ram-allocator";
import { getRamBudgetTotal } from "../scheduler/ram-allocator";
import {
  executeExecutionPlan,
  planExecutionRequests,
} from "../core/execution-engine";
import { createBatchPlan } from "../common/scheduler";
import { calculateBatchThreads } from "../common/batching";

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
  const hackScript = "hack-once.js";
  const growScript = "grow-once.js";
  const weakenScript = "weaken-once.js";

  const batch = findFittingBatch(ns, options);

  if (!batch) {
    ns.print(`[BATCH] No fitting batch for ${options.target}`);
    return batchResult(false, 0, 0, 0, 0, 0, [], [], [], `No fitting atomic batch for ${options.target}.`);
  }

  const { ratio, threads } = batch;
  const batchGroups = chooseBatchGroupCount(options, batch.estimatedRam, ratio);

  if (batchGroups <= 0) {
    ns.print(`[BATCH] No batch group fits current safety constraints for ${options.target}`);
    return batchResult(false, 0, 0, 0, 0, 0, [], [], [], `No safe batch group count for ${options.target}.`);
  }

  ns.print(
    `[BATCH] ${options.target} ratio=${ns.format.percent(ratio)} ` +
      `groups=${batchGroups} ` +
      `H=${threads.hackThreads} W1=${threads.weaken1Threads} ` +
      `G=${threads.growThreads} W2=${threads.weaken2Threads}`
  );

  const executionPlan = findFittingExecutionPlan(ns, options, {
    hackScript,
    growScript,
    weakenScript,
    threads,
    maxBatchGroups: batchGroups,
  });

  if (!executionPlan) {
    ns.print("[BATCH][WARN] Atomic batch plan does not fit allocated RAM.");
    return batchResult(false, 0, 0, 0, 0, 0, [], [], [], "Atomic batch plan does not fit allocated RAM.");
  }

  const result = await executeExecutionPlan(ns, executionPlan.plan);
  const plannedRam = batch.estimatedRam * executionPlan.batchGroups;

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

function findFittingBatch(
  ns: NS,
  options: BatchEngineOptions
): {
  ratio: number;
  threads: ReturnType<typeof calculateBatchThreads>;
  estimatedRam: number;
} | null {
  let ratio = options.requestedHackRatio;

  const hackRam = ns.getScriptRam("hack-once.js", "home");
  const growRam = ns.getScriptRam("grow-once.js", "home");
  const weakenRam = ns.getScriptRam("weaken-once.js", "home");

  while (ratio >= 0.001) {
    const threads = calculateBatchThreads(ns, options.target, {
      hackMoneyRatio: ratio,
    });

    if (
      threads.hackThreads <= 0 ||
      threads.growThreads <= 0 ||
      threads.weaken1Threads < 0 ||
      threads.weaken2Threads < 0
    ) {
      ratio *= 0.8;
      continue;
    }

    const estimatedRam =
      threads.hackThreads * hackRam +
      threads.weaken1Threads * weakenRam +
      threads.growThreads * growRam +
      threads.weaken2Threads * weakenRam;

    if (estimatedRam <= getRamBudgetTotal(options.ramBudget)) {
      return { ratio, threads, estimatedRam };
    }

    ratio *= 0.8;
  }

  return null;
}

function chooseBatchGroupCount(options: BatchEngineOptions, batchRam: number, hackRatio: number): number {
  if (batchRam <= 0 || hackRatio <= 0) return 0;

  const budgetLimit = Math.floor(getRamBudgetTotal(options.ramBudget) / batchRam);
  const safetyLimit = Math.max(1, Math.floor((options.maxTotalHackRatio ?? 0.30) / hackRatio));
  const configuredLimit = Math.max(1, Math.floor(options.maxBatchGroups ?? Number.POSITIVE_INFINITY));

  return Math.max(0, Math.min(budgetLimit, safetyLimit, configuredLimit));
}

function findFittingExecutionPlan(
  ns: NS,
  options: BatchEngineOptions,
  batch: {
    hackScript: string;
    growScript: string;
    weakenScript: string;
    threads: ReturnType<typeof calculateBatchThreads>;
    maxBatchGroups: number;
  }
): { plan: NonNullable<ReturnType<typeof planExecutionRequests>>; batchGroups: number } | null {
  for (let batchGroups = batch.maxBatchGroups; batchGroups >= 1; batchGroups--) {
    const requests = buildBatchRequests(ns, options, batch, batchGroups);
    const plan = planExecutionRequests(ns, requests, {
      homeReservedRam: options.homeReservedRam,
      ramBudget: options.ramBudget,
    });

    if (plan) return { plan, batchGroups };
  }

  return null;
}

function buildBatchRequests(
  ns: NS,
  options: BatchEngineOptions,
  batch: {
    hackScript: string;
    growScript: string;
    weakenScript: string;
    threads: ReturnType<typeof calculateBatchThreads>;
  },
  batchGroups: number
): ExecutionRequest[] {
  const requests: ExecutionRequest[] = [];

  for (let index = 0; index < batchGroups; index++) {
    const offset = index * options.spacingMs * 4;
    const plan = createBatchPlan(ns, options.target, options.spacingMs);

    requests.push(
      {
        role: "money",
        script: batch.hackScript,
        threads: batch.threads.hackThreads,
        args: [options.target, plan.hackDelay + offset],
        priority: 100,
      },
      {
        role: "money",
        script: batch.weakenScript,
        threads: batch.threads.weaken1Threads,
        args: [options.target, plan.weaken1Delay + offset],
        priority: 100,
      },
      {
        role: "money",
        script: batch.growScript,
        threads: batch.threads.growThreads,
        args: [options.target, plan.growDelay + offset],
        priority: 100,
      },
      {
        role: "money",
        script: batch.weakenScript,
        threads: batch.threads.weaken2Threads,
        args: [options.target, plan.weaken2Delay + offset],
        priority: 100,
      }
    );
  }

  return requests;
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
