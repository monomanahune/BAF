import type { NS } from "@ns";
import {
  InfrastructureStrategicOpportunityEvaluator,
  type InfrastructureStrategicOpportunityEvaluation,
} from "../infrastructure/infrastructure-strategic-opportunity-evaluator";
import type { StrategicEvaluationContext } from "../strategy/strategic-decision";

export async function main(ns: NS): Promise<void> {
  runAffordablePurchasedServerOpportunityTest();
  runBudgetReserveSpendablePlanningTest();
  runReserveEqualsBudgetTest();
  runReserveExceedsBudgetTest();
  runPlanBelowSpendableBudgetTest();
  runNoAffordablePlanTest();
  runNoUsefulUpgradeTest();
  runDeterministicResultTest();
  runMetricPropagationTest();
  runNoExecutionTest();
  ns.tprint("Infrastructure strategic opportunity evaluator regression test passed.");
}

function runAffordablePurchasedServerOpportunityTest(): void {
  const fakeNs = createInfrastructureNs({ money: 100_000 });
  const evaluation = evaluate(fakeNs, {
    availableMoney: 100_000,
    financialReserve: 10_000,
    horizonSeconds: 3_600,
  });
  const opportunity = evaluation.opportunities[0];

  if (!opportunity) {
    throw new Error("Expected affordable purchased server opportunity.");
  }

  if (!opportunity.affordable || opportunity.domain !== "infrastructure") {
    throw new Error("Expected infrastructure opportunity to be affordable.");
  }
}

function runBudgetReserveSpendablePlanningTest(): void {
  const fakeNs = createInfrastructureNs({
    money: 1_000_000,
    ramLimit: 1024,
  });
  const evaluation = evaluate(fakeNs, {
    availableMoney: 1_000_000,
    financialReserve: 100_000,
    horizonSeconds: 3_600,
  });
  const opportunity = evaluation.opportunities[0];

  if (!opportunity) {
    throw new Error("Expected purchased server opportunity under spendable budget.");
  }

  if (evaluation.spendableBudget !== 900_000) {
    throw new Error(`Expected spendable budget 900000, got ${evaluation.spendableBudget}.`);
  }

  if (opportunity.planCost !== 900_000 || opportunity.netRamGain !== 900) {
    throw new Error(
      `Expected optimal plan cost/gain 900000/900, got ${opportunity.planCost}/${opportunity.netRamGain}.`
    );
  }

  if (!opportunity.affordable) {
    throw new Error("Expected spendable-budget plan to be affordable.");
  }

  if (opportunity.availableMoney !== 1_000_000 || opportunity.reserveRequired !== 100_000) {
    throw new Error("Expected available money and required reserve to be preserved.");
  }
}

function runReserveEqualsBudgetTest(): void {
  const fakeNs = createInfrastructureNs({ money: 100_000, ramLimit: 1024 });
  const evaluation = evaluate(fakeNs, {
    availableMoney: 100_000,
    financialReserve: 100_000,
    horizonSeconds: 3_600,
  });

  if (evaluation.spendableBudget !== 0 || evaluation.opportunities.length !== 0) {
    throw new Error("Expected no opportunity when reserve equals available budget.");
  }
}

function runReserveExceedsBudgetTest(): void {
  const fakeNs = createInfrastructureNs({ money: 100_000, ramLimit: 1024 });
  const evaluation = evaluate(fakeNs, {
    availableMoney: 100_000,
    financialReserve: 150_000,
    horizonSeconds: 3_600,
  });

  if (evaluation.spendableBudget !== 0 || evaluation.opportunities.length !== 0) {
    throw new Error("Expected no opportunity when reserve exceeds available budget.");
  }
}

function runPlanBelowSpendableBudgetTest(): void {
  const fakeNs = createInfrastructureNs({
    money: 20_000,
    serverLimit: 1,
    ramLimit: 16,
  });
  const evaluation = evaluate(fakeNs, {
    availableMoney: 20_000,
    financialReserve: 0,
    horizonSeconds: 3_600,
  });
  const opportunity = evaluation.opportunities[0];

  if (!opportunity) {
    throw new Error("Expected opportunity with plan below spendable budget.");
  }

  if (opportunity.planCost !== 16_000 || opportunity.spendableBudget !== 20_000) {
    throw new Error(
      `Expected plan cost 16000 below spendable 20000, got ${opportunity.planCost}/${opportunity.spendableBudget}.`
    );
  }
}

function runNoAffordablePlanTest(): void {
  const fakeNs = createInfrastructureNs({ money: 1_999, ramLimit: 16 });
  const evaluation = evaluate(fakeNs, {
    availableMoney: 1_999,
    financialReserve: 0,
    horizonSeconds: 3_600,
  });

  if (evaluation.opportunities.length !== 0) {
    throw new Error("Expected no opportunity when no action fits the spendable budget.");
  }

  if (!evaluation.skippedReason?.includes("No purchased server investment")) {
    throw new Error(`Expected no-affordable-plan reason, got ${evaluation.skippedReason ?? "none"}.`);
  }
}

function runNoUsefulUpgradeTest(): void {
  const servers = createPurchasedServers(25, 16);
  const fakeNs = createInfrastructureNs({
    money: 1_000_000,
    purchasedServers: servers,
    ram: servers.reduce<Record<string, number>>((result, server) => {
      result[server] = 16;
      return result;
    }, {}),
  });
  const evaluation = evaluate(fakeNs);

  if (evaluation.opportunities.length !== 0) {
    throw new Error("Expected no opportunity when all purchased servers are already at max RAM.");
  }

  if (!evaluation.skippedReason) {
    throw new Error("Expected explicit skipped reason when no useful upgrade exists.");
  }
}

function runDeterministicResultTest(): void {
  const fakeNsA = createInfrastructureNs({ money: 100_000 });
  const fakeNsB = createInfrastructureNs({ money: 100_000 });
  const first = evaluate(fakeNsA).opportunities[0];
  const second = evaluate(fakeNsB).opportunities[0];

  if (!first || !second) {
    throw new Error("Expected deterministic opportunities.");
  }

  const firstSignature = getOpportunitySignature(first);
  const secondSignature = getOpportunitySignature(second);

  if (firstSignature !== secondSignature) {
    throw new Error(`Expected deterministic result, got ${firstSignature} and ${secondSignature}.`);
  }
}

function runMetricPropagationTest(): void {
  const fakeNs = createInfrastructureNs({
    money: 20_000,
    purchasedServers: ["pserv-a"],
    ram: {
      "pserv-a": 4,
    },
  });
  const evaluation = evaluate(fakeNs, {
    availableMoney: 20_000,
    financialReserve: 0,
    horizonSeconds: 7_200,
  });
  const opportunity = evaluation.opportunities[0];

  if (!opportunity) {
    throw new Error("Expected metrics opportunity.");
  }

  if (opportunity.horizonSeconds !== 7_200) {
    throw new Error("Expected horizon to be propagated from strategic context.");
  }

  if (opportunity.currentPurchasedRam !== 4) {
    throw new Error(`Expected current purchased RAM 4, got ${opportunity.currentPurchasedRam}.`);
  }

  if (opportunity.projectedPurchasedRam !== opportunity.currentPurchasedRam + opportunity.netRamGain) {
    throw new Error("Expected projected RAM to equal current RAM plus net gain.");
  }

  if (opportunity.cost !== evaluation.purchasedServerPlan.totalCost) {
    throw new Error("Expected opportunity cost to come from purchased server plan.");
  }

  if (opportunity.planCost !== evaluation.purchasedServerPlan.totalCost) {
    throw new Error("Expected opportunity plan cost to come from purchased server plan.");
  }

  if (opportunity.spendableBudget !== evaluation.spendableBudget) {
    throw new Error("Expected opportunity spendable budget to match evaluation.");
  }

  if (opportunity.ramEfficiency !== evaluation.purchasedServerPlan.efficiency) {
    throw new Error("Expected RAM efficiency to be propagated from the plan.");
  }
}

function runNoExecutionTest(): void {
  const fakeNs = createInfrastructureNs({ money: 100_000 });
  evaluate(fakeNs);

  if (fakeNs.executionCount() !== 0) {
    throw new Error("Expected evaluator not to call purchase, delete or kill APIs.");
  }
}

function evaluate(
  ns: FakeInfrastructureNs,
  context: StrategicEvaluationContext = {
    availableMoney: 100_000,
    financialReserve: 0,
    horizonSeconds: 3_600,
  }
): InfrastructureStrategicOpportunityEvaluation {
  return new InfrastructureStrategicOpportunityEvaluator(ns).evaluateInfrastructureOpportunities(context);
}

function getOpportunitySignature(opportunity: {
  id: string;
  cost: number;
  netRamGain: number;
  currentPurchasedRam: number;
  projectedPurchasedRam: number;
  affordable: boolean;
}): string {
  return [
    opportunity.id,
    opportunity.cost,
    opportunity.netRamGain,
    opportunity.currentPurchasedRam,
    opportunity.projectedPurchasedRam,
    opportunity.affordable,
  ].join(":");
}

function createPurchasedServers(count: number, ram: number): string[] {
  const servers: string[] = [];

  for (let i = 0; i < count; i++) {
    servers.push(`pserv-${String(i).padStart(2, "0")}`);
  }

  return servers;
}

interface FakeInfrastructureOptions {
  money: number;
  purchasedServers?: string[];
  ram?: Record<string, number>;
  ramLimit?: number;
  serverLimit?: number;
}

interface FakeInfrastructureNs extends NS {
  executionCount: () => number;
}

function createInfrastructureNs(options: FakeInfrastructureOptions): FakeInfrastructureNs {
  let executionCount = 0;
  const purchasedServers = options.purchasedServers ?? [];
  const ram: Record<string, number> = {
    home: 64,
    n00dles: 16,
    ...options.ram,
  };

  for (const server of purchasedServers) {
    ram[server] = ram[server] ?? 2;
  }

  return {
    args: [],
    scan: (server: string) => {
      if (server === "home") {
        return ["n00dles", ...purchasedServers];
      }

      return ["home"];
    },
    hasRootAccess: () => true,
    getServerMaxRam: (server: string) => ram[server] ?? 0,
    getServerMoneyAvailable: () => options.money,
    executionCount: () => executionCount,
    killall: () => {
      executionCount++;
      return true;
    },
    cloud: {
      getServerNames: () => [...purchasedServers],
      getServerLimit: () => options.serverLimit ?? 25,
      getRamLimit: () => options.ramLimit ?? 16,
      getServerCost: (serverRam: number) => serverRam * 1_000,
      getServerUpgradeCost: (server: string, targetRam: number) => {
        const currentRam = ram[server] ?? 0;
        return (targetRam - currentRam) * 1_000;
      },
      purchaseServer: () => {
        executionCount++;
        return "";
      },
      deleteServer: () => {
        executionCount++;
        return false;
      },
    },
  } as unknown as FakeInfrastructureNs;
}
