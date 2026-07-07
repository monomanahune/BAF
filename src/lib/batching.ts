import type { NS } from "@ns";

export interface BatchThreads {
  hackThreads: number;
  weaken1Threads: number;
  growThreads: number;
  weaken2Threads: number;

  hackPercent: number;
  growMultiplier: number;

  hackSecurityIncrease: number;
  growSecurityIncrease: number;
  weaken1SecurityDecrease: number;
  weaken2SecurityDecrease: number;
}

export interface BatchOptions {
  hackMoneyRatio?: number; // 0.05 = voler 5% du serveur par batch
}

export function calculateBatchThreads(
  ns: NS,
  target: string,
  options: BatchOptions = {}
): BatchThreads {
  const hackMoneyRatio = options.hackMoneyRatio ?? 0.05;

  const hackPercentPerThread = ns.hackAnalyze(target);

  const hackThreads = Math.max(
    1,
    Math.floor(hackMoneyRatio / Math.max(hackPercentPerThread, 0.000001))
  );

  const actualHackRatio = hackThreads * hackPercentPerThread;

  const growMultiplier = 1 / Math.max(1 - actualHackRatio, 0.01);

  const growThreads = Math.max(
    1,
    Math.ceil(ns.growthAnalyze(target, growMultiplier))
  );

  const hackSecurityIncrease = ns.hackAnalyzeSecurity(hackThreads, target);
  const growSecurityIncrease = ns.growthAnalyzeSecurity(growThreads, target);

  const weakenPerThread = ns.weakenAnalyze(1);

  const weaken1Threads = Math.max(
    1,
    Math.ceil(hackSecurityIncrease / weakenPerThread)
  );

  const weaken2Threads = Math.max(
    1,
    Math.ceil(growSecurityIncrease / weakenPerThread)
  );

  return {
    hackThreads,
    weaken1Threads,
    growThreads,
    weaken2Threads,

    hackPercent: actualHackRatio,
    growMultiplier,

    hackSecurityIncrease,
    growSecurityIncrease,
    weaken1SecurityDecrease: weaken1Threads * weakenPerThread,
    weaken2SecurityDecrease: weaken2Threads * weakenPerThread,
  };
}