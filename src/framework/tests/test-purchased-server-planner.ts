import type { NS } from "@ns";
import {
  planPurchasedServers,
  type PurchasedServerPlan,
} from "../infrastructure/purchased-server-planner";
import type { InfrastructureUpgradeOption } from "../infrastructure/infrastructure-upgrade-analyzer";

export async function main(ns: NS): Promise<void> {
  runMaxServersPlanningTest();
  runMixedSizeBudgetTest();
  runInsufficientBudgetTest();
  runFullLimitReplacementTest();
  runPartialReplacementTest();
  runNoImprovementTest();
  runReservePlanningTest();
  runDeterministicOrderingTest();
  ns.tprint("Purchased server planner regression test passed.");
}

function runMaxServersPlanningTest(): void {
  const plan = planPurchasedServers(createPlannerNs({ purchasedServers: [], limit: 25 }), {
    budget: 25 * 16_000,
    recommendations: [createRecommendation("purchased-server")],
  });

  assertPlan(plan, {
    steps: 25,
    totalCost: 25 * 16_000,
    netRamGain: 25 * 16,
    currentPurchasedRam: 0,
    projectedPurchasedRam: 25 * 16,
    slotsUsedBefore: 0,
    slotsUsedAfter: 25,
  });

  if (!plan.steps.every((step) => step.type === "buy" && step.targetRam === 16)) {
    throw new Error("Expected planner to buy 25 maximum RAM servers.");
  }
}

function runMixedSizeBudgetTest(): void {
  const plan = planPurchasedServers(createPlannerNs({ purchasedServers: [], limit: 3 }), {
    budget: 14_000,
    recommendations: [createRecommendation("purchased-server")],
  });

  assertPlan(plan, {
    steps: 3,
    totalCost: 14_000,
    netRamGain: 14,
    currentPurchasedRam: 0,
    projectedPurchasedRam: 14,
    slotsUsedBefore: 0,
    slotsUsedAfter: 3,
  });

  assertTargetRams(plan, [8, 4, 2]);
}

function runInsufficientBudgetTest(): void {
  const plan = planPurchasedServers(createPlannerNs({ purchasedServers: [], limit: 25 }), {
    budget: 1_999,
    recommendations: [createRecommendation("purchased-server")],
  });

  assertPlan(plan, {
    steps: 0,
    totalCost: 0,
    netRamGain: 0,
    currentPurchasedRam: 0,
    projectedPurchasedRam: 0,
    slotsUsedBefore: 0,
    slotsUsedAfter: 0,
  });
}

function runFullLimitReplacementTest(): void {
  const purchasedServers = createPurchasedServers(25, 2);
  const plan = planPurchasedServers(createPlannerNs({ purchasedServers, limit: 25 }), {
    budget: 25 * 14_000,
    recommendations: [createRecommendation("purchased-server-replacement")],
  });

  assertPlan(plan, {
    steps: 25,
    totalCost: 25 * 14_000,
    netRamGain: 25 * 14,
    currentPurchasedRam: 25 * 2,
    projectedPurchasedRam: 25 * 16,
    slotsUsedBefore: 25,
    slotsUsedAfter: 25,
  });

  if (!plan.steps.every((step) => step.type === "replace" && step.targetRam === 16)) {
    throw new Error("Expected planner to replace all existing servers at the limit.");
  }
}

function runPartialReplacementTest(): void {
  const purchasedServers = ["pserv-a", "pserv-b", "pserv-c"];
  const plan = planPurchasedServers(
    createPlannerNs({
      purchasedServers,
      limit: 3,
      ram: {
        "pserv-a": 2,
        "pserv-b": 4,
        "pserv-c": 16,
      },
    }),
    {
      budget: 14_000,
      recommendations: [createRecommendation("purchased-server-replacement")],
    }
  );

  assertPlan(plan, {
    steps: 1,
    totalCost: 14_000,
    netRamGain: 14,
    currentPurchasedRam: 22,
    projectedPurchasedRam: 36,
    slotsUsedBefore: 3,
    slotsUsedAfter: 3,
  });

  if (plan.steps[0]?.host !== "pserv-a" || plan.steps[0]?.targetRam !== 16) {
    throw new Error("Expected partial replacement to upgrade pserv-a to 16GB.");
  }
}

function runNoImprovementTest(): void {
  const purchasedServers = ["pserv-a", "pserv-b"];
  const plan = planPurchasedServers(
    createPlannerNs({
      purchasedServers,
      limit: 2,
      ram: {
        "pserv-a": 16,
        "pserv-b": 16,
      },
    }),
    {
      budget: 100_000,
      recommendations: [createRecommendation("purchased-server-replacement")],
    }
  );

  assertPlan(plan, {
    steps: 0,
    totalCost: 0,
    netRamGain: 0,
    currentPurchasedRam: 32,
    projectedPurchasedRam: 32,
    slotsUsedBefore: 2,
    slotsUsedAfter: 2,
  });
}

function runReservePlanningTest(): void {
  const plan = planPurchasedServers(createPlannerNs({ purchasedServers: [], limit: 3 }), {
    budget: 20_000,
    reserve: 8_000,
    recommendations: [createRecommendation("purchased-server")],
  });

  assertPlan(plan, {
    steps: 2,
    totalCost: 12_000,
    netRamGain: 12,
    currentPurchasedRam: 0,
    projectedPurchasedRam: 12,
    slotsUsedBefore: 0,
    slotsUsedAfter: 2,
    reserve: 8_000,
    remainingBudget: 8_000,
  });

  assertTargetRams(plan, [8, 4]);
}

function runDeterministicOrderingTest(): void {
  const planA = planPurchasedServers(
    createPlannerNs({
      purchasedServers: ["pserv-b", "pserv-a", "pserv-c"],
      limit: 3,
      ram: {
        "pserv-a": 2,
        "pserv-b": 4,
        "pserv-c": 2,
      },
    }),
    {
      budget: 28_000,
      recommendations: [createRecommendation("purchased-server-replacement")],
    }
  );

  const planB = planPurchasedServers(
    createPlannerNs({
      purchasedServers: ["pserv-c", "pserv-b", "pserv-a"],
      limit: 3,
      ram: {
        "pserv-a": 2,
        "pserv-b": 4,
        "pserv-c": 2,
      },
    }),
    {
      budget: 28_000,
      recommendations: [createRecommendation("purchased-server-replacement")],
    }
  );

  const signatureA = getPlanSignature(planA);
  const signatureB = getPlanSignature(planB);

  if (signatureA !== signatureB) {
    throw new Error(`Expected deterministic plan ordering, got ${signatureA} and ${signatureB}.`);
  }

  for (let i = 1; i < planA.steps.length; i++) {
    const previous = planA.steps[i - 1];
    const current = planA.steps[i];

    if (previous.targetRam < current.targetRam) {
      throw new Error("Expected actions to be ordered by target RAM descending.");
    }

    if (
      previous.targetRam === current.targetRam &&
      (previous.host ?? "").localeCompare(current.host ?? "") > 0
    ) {
      throw new Error("Expected actions with the same target RAM to be ordered by hostname.");
    }
  }
}

function assertPlan(
  plan: PurchasedServerPlan,
  expected: {
    steps: number;
    totalCost: number;
    netRamGain: number;
    currentPurchasedRam: number;
    projectedPurchasedRam: number;
    slotsUsedBefore: number;
    slotsUsedAfter: number;
    reserve?: number;
    remainingBudget?: number;
  }
): void {
  if (plan.steps.length !== expected.steps) {
    throw new Error(`Expected ${expected.steps} steps, got ${plan.steps.length}.`);
  }

  if (plan.totalCost !== expected.totalCost) {
    throw new Error(`Expected cost ${expected.totalCost}, got ${plan.totalCost}.`);
  }

  if (plan.netRamGain !== expected.netRamGain) {
    throw new Error(`Expected RAM gain ${expected.netRamGain}, got ${plan.netRamGain}.`);
  }

  if (plan.totalRamGain !== expected.netRamGain) {
    throw new Error(`Expected legacy total RAM gain ${expected.netRamGain}, got ${plan.totalRamGain}.`);
  }

  if (plan.currentPurchasedRam !== expected.currentPurchasedRam) {
    throw new Error(
      `Expected current purchased RAM ${expected.currentPurchasedRam}, got ${plan.currentPurchasedRam}.`
    );
  }

  if (plan.projectedPurchasedRam !== expected.projectedPurchasedRam) {
    throw new Error(
      `Expected projected purchased RAM ${expected.projectedPurchasedRam}, got ${plan.projectedPurchasedRam}.`
    );
  }

  if (plan.slotsUsedBefore !== expected.slotsUsedBefore) {
    throw new Error(`Expected slots before ${expected.slotsUsedBefore}, got ${plan.slotsUsedBefore}.`);
  }

  if (plan.slotsUsedAfter !== expected.slotsUsedAfter) {
    throw new Error(`Expected slots after ${expected.slotsUsedAfter}, got ${plan.slotsUsedAfter}.`);
  }

  if (expected.reserve !== undefined && plan.reserve !== expected.reserve) {
    throw new Error(`Expected reserve ${expected.reserve}, got ${plan.reserve}.`);
  }

  if (expected.remainingBudget !== undefined && plan.remainingBudget !== expected.remainingBudget) {
    throw new Error(`Expected remaining budget ${expected.remainingBudget}, got ${plan.remainingBudget}.`);
  }
}

function assertTargetRams(plan: PurchasedServerPlan, expected: number[]): void {
  const actual = plan.steps.map((step) => step.targetRam);

  if (actual.join(",") !== expected.join(",")) {
    throw new Error(`Expected target RAMs ${expected.join(",")}, got ${actual.join(",")}.`);
  }
}

function getPlanSignature(plan: PurchasedServerPlan): string {
  return plan.steps
    .map((step) => `${step.targetRam}:${step.host ?? ""}:${step.type}:${step.cost}`)
    .join("|");
}

function createRecommendation(type: InfrastructureUpgradeOption["type"]): InfrastructureUpgradeOption {
  return {
    type,
    cost: 1,
    ramGain: 1,
    efficiency: 1,
    affordable: true,
    reason: "test recommendation",
  };
}

function createPurchasedServers(count: number, ram: number): string[] {
  const servers: string[] = [];

  for (let i = 0; i < count; i++) {
    servers.push(`pserv-${String(i).padStart(2, "0")}`);
  }

  serverRam = servers.reduce<Record<string, number>>((result, server) => {
    result[server] = ram;
    return result;
  }, {});

  return servers;
}

let serverRam: Record<string, number> = {};

function createPlannerNs(options: {
  purchasedServers: string[];
  limit: number;
  ram?: Record<string, number>;
}): NS {
  const ram = options.ram ?? serverRam;

  return {
    getServerMaxRam: (server: string) => ram[server] ?? 0,
    cloud: {
      getServerNames: () => [...options.purchasedServers],
      getServerLimit: () => options.limit,
      getRamLimit: () => 16,
      getServerCost: (serverRam: number) => serverRam * 1_000,
      getServerUpgradeCost: (server: string, targetRam: number) => {
        const currentRam = ram[server] ?? 0;
        return (targetRam - currentRam) * 1_000;
      },
    },
  } as unknown as NS;
}
