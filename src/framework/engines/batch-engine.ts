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
}

export async function runBatchEngine(
  ns: NS,
  options: BatchEngineOptions
): Promise<boolean> {
  const hackScript = "hack-once.js";
  const growScript = "grow-once.js";
  const weakenScript = "weaken-once.js";

  const plan = createBatchPlan(ns, options.target, options.spacingMs);

  const batch = findFittingBatch(ns, options);

  if (!batch) {
    ns.print(`[BATCH] No fitting batch for ${options.target}`);
    return false;
  }

  const { ratio, threads } = batch;

  ns.print(
    `[BATCH] ${options.target} ratio=${ns.format.percent(ratio)} ` +
      `H=${threads.hackThreads} W1=${threads.weaken1Threads} ` +
      `G=${threads.growThreads} W2=${threads.weaken2Threads}`
  );

  const requests: ExecutionRequest[] = [
    {
      role: "money",
      script: hackScript,
      threads: threads.hackThreads,
      args: [options.target, plan.hackDelay],
      priority: 100,
    },
    {
      role: "money",
      script: weakenScript,
      threads: threads.weaken1Threads,
      args: [options.target, plan.weaken1Delay],
      priority: 100,
    },
    {
      role: "money",
      script: growScript,
      threads: threads.growThreads,
      args: [options.target, plan.growDelay],
      priority: 100,
    },
    {
      role: "money",
      script: weakenScript,
      threads: threads.weaken2Threads,
      args: [options.target, plan.weaken2Delay],
      priority: 100,
    },
  ];

  const executionPlan = planExecutionRequests(ns, requests, {
    homeReservedRam: options.homeReservedRam,
    ramBudget: options.ramBudget,
  });

  if (!executionPlan) {
    ns.print("[BATCH][WARN] Atomic batch plan does not fit allocated RAM.");
    return false;
  }

  const result = await executeExecutionPlan(ns, executionPlan);

  if (!result.success) {
    ns.print(
      `[BATCH][WARN] Atomic batch launch incomplete ` +
        `${result.launchedThreads}/${result.requestedThreads}`
    );
    return false;
  }

  return true;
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
