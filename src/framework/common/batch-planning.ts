import type { NS } from "@ns";
import type { ExecutionRequest } from "../core/execution-request";
import { calculateBatchThreads, type BatchThreads } from "./batching";
import { createBatchPlan } from "./scheduler";

export interface BatchTargetCapacityPlan {
  readonly target: string;
  readonly requestedHackRatio: number;
  readonly actualHackRatio: number;
  readonly threads: Readonly<BatchThreads>;
  readonly singleBatchRam: number;
  readonly maximumGroups: number;
  readonly expectedMoneyPerSecondPerGroup: number;
  readonly expectedMoneyPerGbSecond: number;
}

export interface BatchTargetCapacityOptions {
  readonly requestedHackRatio: number;
  readonly maximumTotalHackRatio: number;
  readonly maximumSingleBatchRam: number;
}

export function planBatchTargetCapacity(
  ns: NS,
  target: string,
  options: BatchTargetCapacityOptions
): BatchTargetCapacityPlan | null {
  const hackRam = ns.getScriptRam("hack-once.js", "home");
  const growRam = ns.getScriptRam("grow-once.js", "home");
  const weakenRam = ns.getScriptRam("weaken-once.js", "home");
  let requestedHackRatio = options.requestedHackRatio;

  while (requestedHackRatio >= 0.001) {
    const threads = calculateBatchThreads(ns, target, {
      hackMoneyRatio: requestedHackRatio,
    });
    const singleBatchRam =
      threads.hackThreads * hackRam +
      threads.weaken1Threads * weakenRam +
      threads.growThreads * growRam +
      threads.weaken2Threads * weakenRam;
    const maximumGroups = Math.floor(
      Math.max(0, options.maximumTotalHackRatio) /
      Math.max(threads.hackPercent, 0.000001)
    );

    if (
      threads.hackThreads > 0 &&
      threads.growThreads > 0 &&
      threads.weaken1Threads > 0 &&
      threads.weaken2Threads > 0 &&
      singleBatchRam > 0 &&
      singleBatchRam <= options.maximumSingleBatchRam &&
      maximumGroups > 0
    ) {
      const weakenSeconds = Math.max(0.001, ns.getWeakenTime(target) / 1000);
      const expectedMoneyPerSecondPerGroup =
        ns.getServerMaxMoney(target) *
        threads.hackPercent *
        ns.hackAnalyzeChance(target) /
        weakenSeconds;
      return Object.freeze({
        target,
        requestedHackRatio,
        actualHackRatio: threads.hackPercent,
        threads: Object.freeze({ ...threads }),
        singleBatchRam,
        maximumGroups,
        expectedMoneyPerSecondPerGroup,
        expectedMoneyPerGbSecond: expectedMoneyPerSecondPerGroup / singleBatchRam,
      });
    }

    requestedHackRatio *= 0.8;
  }

  return null;
}

export function createBatchExecutionRequests(
  ns: NS,
  capacity: BatchTargetCapacityPlan,
  batchGroups: number,
  spacingMs: number,
  startingGroupIndex = 0
): ExecutionRequest[] {
  const requests: ExecutionRequest[] = [];

  for (let localIndex = 0; localIndex < batchGroups; localIndex++) {
    const groupIndex = startingGroupIndex + localIndex;
    const offset = groupIndex * spacingMs * 4;
    const plan = createBatchPlan(ns, capacity.target, spacingMs);
    requests.push(
      request("hack-once.js", capacity.threads.hackThreads, capacity.target, plan.hackDelay + offset),
      request("weaken-once.js", capacity.threads.weaken1Threads, capacity.target, plan.weaken1Delay + offset),
      request("grow-once.js", capacity.threads.growThreads, capacity.target, plan.growDelay + offset),
      request("weaken-once.js", capacity.threads.weaken2Threads, capacity.target, plan.weaken2Delay + offset)
    );
  }

  return requests;
}

function request(
  script: string,
  threads: number,
  target: string,
  delay: number
): ExecutionRequest {
  return {
    role: "money",
    script,
    threads,
    args: [target, delay],
    priority: 100,
  };
}
