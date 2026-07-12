import type {
  PurchasedServerPlan,
  PurchasedServerPlanStep,
} from "./purchased-server-planner";

export function getPurchasedServerPlanFingerprint(plan: PurchasedServerPlan): string {
  const source = [
    plan.budget,
    plan.spendableBudget,
    plan.reserve,
    plan.totalCost,
    plan.currentPurchasedRam,
    plan.projectedPurchasedRam,
    plan.netRamGain,
    plan.totalRamGain,
    plan.remainingBudget,
    plan.slotsUsedBefore,
    plan.slotsUsedAfter,
    ...plan.steps.map(getStepFingerprint),
  ].join("|");

  return `psp:${hashString(source)}`;
}

function getStepFingerprint(step: PurchasedServerPlanStep): string {
  return [
    step.type,
    step.host ?? "none",
    step.targetRam,
    step.cost,
    step.ramGain,
  ].join(":");
}

function hashString(value: string): string {
  let hash = 2166136261;

  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return (hash >>> 0).toString(36);
}
