import type { NS } from "@ns";
import {
  planPurchasedServers,
  type PurchasedServerPlan,
} from "../infrastructure/purchased-server-planner";
import type { InfrastructureUpgradeOption } from "../infrastructure/infrastructure-upgrade-analyzer";

export async function main(ns: NS): Promise<void> {
  runMultiplePurchasePlanningTest();
  runReplacementPlanningTest();
  ns.tprint("Purchased server planner regression test passed.");
}

function runMultiplePurchasePlanningTest(): void {
  const plan = planPurchasedServers(createPlannerNs([], 3), {
    budget: 24_000,
    recommendations: [createRecommendation("purchased-server")],
  });

  assertPlan(plan, {
    steps: 3,
    totalCost: 24_000,
    totalRamGain: 24,
  });

  if (!plan.steps.every((step) => step.type === "buy" && step.targetRam === 8)) {
    throw new Error("Expected planner to buy three 8GB purchased servers.");
  }
}

function runReplacementPlanningTest(): void {
  const plan = planPurchasedServers(createPlannerNs(["pserv-0", "pserv-1"], 2), {
    budget: 18_000,
    recommendations: [createRecommendation("purchased-server-replacement")],
  });

  assertPlan(plan, {
    steps: 2,
    totalCost: 18_000,
    totalRamGain: 18,
  });

  if (!plan.steps.some((step) => step.host === "pserv-0" && step.targetRam === 16)) {
    throw new Error("Expected planner to upgrade the smallest server to 16GB.");
  }

  if (!plan.steps.some((step) => step.host === "pserv-1" && step.targetRam === 8)) {
    throw new Error("Expected planner to use remaining budget on the second server.");
  }
}

function assertPlan(
  plan: PurchasedServerPlan,
  expected: { steps: number; totalCost: number; totalRamGain: number }
): void {
  if (plan.steps.length !== expected.steps) {
    throw new Error(`Expected ${expected.steps} steps, got ${plan.steps.length}.`);
  }

  if (plan.totalCost !== expected.totalCost) {
    throw new Error(`Expected cost ${expected.totalCost}, got ${plan.totalCost}.`);
  }

  if (plan.totalRamGain !== expected.totalRamGain) {
    throw new Error(`Expected RAM gain ${expected.totalRamGain}, got ${plan.totalRamGain}.`);
  }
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

function createPlannerNs(purchasedServers: string[], limit: number): NS {
  const ram: Record<string, number> = {
    "pserv-0": 2,
    "pserv-1": 4,
  };

  return {
    getServerMaxRam: (server: string) => ram[server] ?? 0,
    cloud: {
      getServerNames: () => purchasedServers,
      getServerLimit: () => limit,
      getRamLimit: () => 16,
      getServerCost: (serverRam: number) => serverRam * 1_000,
      getServerUpgradeCost: (server: string, targetRam: number) => {
        const currentRam = ram[server] ?? 0;
        return (targetRam - currentRam) * 1_000;
      },
    },
  } as unknown as NS;
}
