import type { NS } from "@ns";

export interface BatchPlan {
  hackDelay: number;
  weaken1Delay: number;
  growDelay: number;
  weaken2Delay: number;

  hackTime: number;
  growTime: number;
  weakenTime: number;
}

export function createBatchPlan(
  ns: NS,
  target: string,
  spacing = 200
): BatchPlan {
  const hackTime = ns.getHackTime(target);
  const growTime = ns.getGrowTime(target);
  const weakenTime = ns.getWeakenTime(target);

  const hackFinish = weakenTime + spacing;
  const weaken1Finish = weakenTime + spacing * 2;
  const growFinish = weakenTime + spacing * 3;
  const weaken2Finish = weakenTime + spacing * 4;

  return {
    hackDelay: Math.max(0, hackFinish - hackTime),
    weaken1Delay: Math.max(0, weaken1Finish - weakenTime),
    growDelay: Math.max(0, growFinish - growTime),
    weaken2Delay: Math.max(0, weaken2Finish - weakenTime),

    hackTime,
    growTime,
    weakenTime,
  };
}