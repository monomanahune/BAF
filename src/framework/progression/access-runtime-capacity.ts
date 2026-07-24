import type { PurchasedServerPlan } from "../infrastructure/purchased-server-planner";

export interface AccessRuntimeCapacityHost {
  readonly hostname: string;
  readonly maxRam: number;
  readonly freeRam: number;
}

export interface AccessRuntimeCapacityObservation {
  readonly status: "complete" | "partial" | "failed";
  readonly observedAt: number;
  readonly script: string;
  readonly scriptExists: boolean;
  readonly requiredRam: number;
  readonly targetRam: number;
  readonly targetCost: number;
  readonly money: number;
  readonly hosts: readonly AccessRuntimeCapacityHost[];
  readonly runningHost: string | null;
  readonly purchasedServers: readonly string[];
  readonly purchasedServerRam: number;
  readonly serverLimit: number;
  readonly maximumPurchasedServerRam: number;
  readonly errors: readonly string[];
}

export type AccessRuntimeCapacityPlanStatus =
  | "capacity-available"
  | "purchase-planned"
  | "waiting-budget"
  | "disabled"
  | "blocked";

export interface AccessRuntimeCapacityPlan {
  readonly status: AccessRuntimeCapacityPlanStatus;
  readonly plannedAt: number;
  readonly script: string;
  readonly requiredRam: number;
  readonly targetRam: number;
  readonly cost: number;
  readonly money: number;
  readonly reserve: number;
  readonly spendableMoney: number;
  readonly hostnamePrefix: string | null;
  readonly projectedHostname: string | null;
  readonly infrastructurePlan: PurchasedServerPlan | null;
  readonly reason: string;
}

export interface AccessRuntimeCapacityPolicy {
  readonly automaticPurchaseEnabled: boolean;
  readonly financialReserve: number;
  readonly maximumPurchaseCost: number | null;
  readonly hostnamePrefix: string;
}

export function planAccessRuntimeCapacity(
  observation: AccessRuntimeCapacityObservation,
  policy: AccessRuntimeCapacityPolicy
): AccessRuntimeCapacityPlan {
  const reserve = Math.max(0, policy.financialReserve);
  const spendableMoney = Math.max(0, observation.money - reserve);
  if (observation.runningHost) {
    return planResult(observation, reserve, spendableMoney, {
      status: "capacity-available",
      reason: `${observation.script} is already running on ${observation.runningHost}.`,
    });
  }
  const available = observation.hosts
    .filter((host) => host.freeRam >= observation.requiredRam)
    .sort((a, b) => b.freeRam - a.freeRam || a.hostname.localeCompare(b.hostname))[0];

  if (available && observation.requiredRam > 0) {
    return planResult(observation, reserve, spendableMoney, {
      status: "capacity-available",
      reason: `${available.hostname} already exposes ${available.freeRam}GB free for the ${observation.requiredRam}GB access runtime.`,
    });
  }
  if (!policy.automaticPurchaseEnabled) {
    return planResult(observation, reserve, spendableMoney, {
      status: "disabled",
      reason: "Automatic access-runtime capacity purchase is disabled.",
    });
  }
  if (observation.status !== "complete" || !observation.scriptExists || observation.requiredRam <= 0) {
    return planResult(observation, reserve, spendableMoney, {
      status: "blocked",
      reason: observation.errors.join("; ") || "Access-runtime capacity observation is incomplete.",
    });
  }

  const targetRam = observation.targetRam;
  if (targetRam > observation.maximumPurchasedServerRam) {
    return planResult(observation, reserve, spendableMoney, {
      status: "blocked",
      targetRam,
      reason: `The access runtime needs ${observation.requiredRam}GB, above the ${observation.maximumPurchasedServerRam}GB purchased-server limit.`,
    });
  }
  if (observation.purchasedServers.length >= observation.serverLimit) {
    return planResult(observation, reserve, spendableMoney, {
      status: "blocked",
      targetRam,
      reason: `Purchased-server slots are full (${observation.purchasedServers.length}/${observation.serverLimit}); no server is deleted or upgraded implicitly.`,
    });
  }

  const cost = observation.targetCost;
  if (!Number.isFinite(cost) || cost <= 0) {
    return planResult(observation, reserve, spendableMoney, {
      status: "blocked",
      targetRam,
      reason: `No valid observed purchase price is available for a ${targetRam}GB server.`,
    });
  }
  if (policy.maximumPurchaseCost !== null && cost > policy.maximumPurchaseCost) {
    return planResult(observation, reserve, spendableMoney, {
      status: "blocked",
      targetRam,
      cost,
      reason: `The ${cost} purchase cost exceeds the configured ${policy.maximumPurchaseCost} limit.`,
    });
  }

  const hostnamePrefix = availableHostnamePrefix(policy.hostnamePrefix, observation.purchasedServers);
  const projectedHostname = `${hostnamePrefix}-01`;
  const step = Object.freeze({
    type: "buy" as const,
    host: null,
    targetRam,
    cost,
    ramGain: targetRam,
    reason: `Buy the smallest server that can host ${observation.script} (${observation.requiredRam}GB).`,
  });
  const infrastructurePlan: PurchasedServerPlan = {
    budget: observation.money,
    spendableBudget: spendableMoney,
    reserve,
    totalCost: cost,
    currentPurchasedRam: observation.purchasedServerRam,
    projectedPurchasedRam: observation.purchasedServerRam + targetRam,
    netRamGain: targetRam,
    totalRamGain: targetRam,
    efficiency: targetRam / cost,
    remainingBudget: observation.money - cost,
    slotsUsedBefore: observation.purchasedServers.length,
    slotsUsedAfter: observation.purchasedServers.length + 1,
    steps: [step],
    reason: `Exact one-server prerequisite for ${observation.script}; no broader infrastructure optimization is performed.`,
  };
  Object.freeze(infrastructurePlan.steps);
  Object.freeze(infrastructurePlan);

  return planResult(observation, reserve, spendableMoney, {
    status: spendableMoney >= cost ? "purchase-planned" : "waiting-budget",
    targetRam,
    cost,
    hostnamePrefix,
    projectedHostname,
    infrastructurePlan,
    reason: spendableMoney >= cost
      ? `Buy one ${targetRam}GB server so ${observation.script} can run without consuming the Home reserve.`
      : `Waiting for ${cost + reserve}; current money is ${observation.money} and ${reserve} is preserved.`,
  });
}

export function sameAccessRuntimeCapacityPlan(
  planned: AccessRuntimeCapacityPlan,
  current: AccessRuntimeCapacityPlan
): boolean {
  return planned.status === "purchase-planned" &&
    current.status === "purchase-planned" &&
    planned.script === current.script &&
    planned.requiredRam === current.requiredRam &&
    planned.targetRam === current.targetRam &&
    planned.cost === current.cost &&
    planned.hostnamePrefix === current.hostnamePrefix &&
    planned.projectedHostname === current.projectedHostname;
}

export function nextPurchasedServerRam(requiredRam: number): number {
  if (!Number.isFinite(requiredRam) || requiredRam <= 0) return 0;
  let ram = 2;
  while (ram < requiredRam) ram *= 2;
  return ram;
}

function availableHostnamePrefix(base: string, purchasedServers: readonly string[]): string {
  const occupied = new Set(purchasedServers);
  let candidate = base;
  let suffix = 2;
  while (occupied.has(`${candidate}-01`)) {
    candidate = `${base}-${suffix}`;
    suffix++;
  }
  return candidate;
}

function planResult(
  observation: AccessRuntimeCapacityObservation,
  reserve: number,
  spendableMoney: number,
  overrides: Partial<AccessRuntimeCapacityPlan>
): AccessRuntimeCapacityPlan {
  return Object.freeze({
    status: "blocked",
    plannedAt: observation.observedAt,
    script: observation.script,
    requiredRam: observation.requiredRam,
    targetRam: 0,
    cost: 0,
    money: observation.money,
    reserve,
    spendableMoney,
    hostnamePrefix: null,
    projectedHostname: null,
    infrastructurePlan: null,
    reason: "Access-runtime capacity planning is blocked.",
    ...overrides,
  });
}
