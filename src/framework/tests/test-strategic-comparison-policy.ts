import type { NS } from "@ns";
import { AdvisoryStrategicDecisionEngine } from "../strategy/strategic-decision-engine";
import { LexicographicStrategicComparisonPolicy } from "../strategy/strategic-comparison";
import type {
  StrategicClass,
  StrategicDomain,
  StrategicEfficiencyMetric,
  StrategicEvaluationContext,
  StrategicObjective,
  StrategicOpportunity,
} from "../strategy/strategic-decision";
import type {
  StrategicEvaluationResult,
  StrategicOpportunityEvaluator,
} from "../strategy/strategic-evaluator";
import { InfrastructureStrategicOpportunityEvaluator } from "../infrastructure/infrastructure-strategic-opportunity-evaluator";

type TestCase = {
  name: string;
  run: () => string;
};

export async function main(ns: NS): Promise<void> {
  const tests: TestCase[] = [
    { name: "no opportunities", run: runNoOpportunitiesTest },
    { name: "single opportunity", run: runSingleOpportunityTest },
    { name: "different strategic classes", run: runDifferentClassesTest },
    { name: "active objective alignment", run: runActiveObjectiveAlignmentTest },
    { name: "comparable ETA reduction", run: runComparableEtaTest },
    { name: "different ETA objectives", run: runDifferentEtaObjectivesTest },
    { name: "compatible efficiency metrics", run: runCompatibleEfficiencyTest },
    { name: "different metric units", run: runDifferentMetricUnitsTest },
    { name: "incompatible metric horizons", run: runIncompatibleMetricHorizonsTest },
    { name: "complete tie remains ambiguous", run: runCompleteTieTest },
    { name: "reversed opportunity order", run: runReversedOpportunityOrderTest },
    { name: "reversed evaluator order", run: runReversedEvaluatorOrderTest },
    { name: "missing metrics", run: runMissingMetricsTest },
    { name: "no objective alignment", run: runNoObjectiveAlignmentTest },
    { name: "required tie remains ambiguous", run: runRequiredTieTest },
    { name: "comparison result preserved in cycle", run: runComparisonResultPreservedTest },
    { name: "no runtime calls", run: runNoRuntimeCallsTest },
    { name: "infrastructure metadata", run: runInfrastructureMetadataTest },
  ];

  let failures = 0;

  for (const test of tests) {
    try {
      const reason = test.run();
      ns.tprint(`[TEST][PASS] strategic-comparison-policy: ${test.name} | ${reason}`);
    } catch (error) {
      failures++;
      const message = error instanceof Error ? error.message : String(error);
      ns.tprint(`[TEST][FAIL] strategic-comparison-policy: ${test.name} | ${message}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} strategic comparison policy test(s) failed.`);
  }

  ns.tprint("Strategic comparison policy regression test passed.");
}

function runNoOpportunitiesTest(): string {
  const result = compare([]);

  assertEqual(result.status, "no-eligible-opportunity", "Expected no eligible opportunities.");
  assertEqual(result.inputOpportunityCount, 0, "Expected zero input opportunities.");
  return result.diagnostic;
}

function runSingleOpportunityTest(): string {
  const result = compare([createOpportunity("only", { strategicClass: "investment" })]);

  assertSelected(result.selectedOpportunity?.id, "only");
  return result.appliedCriteria.join(", ");
}

function runDifferentClassesTest(): string {
  const result = compare([
    createOpportunity("investment", { strategicClass: "investment" }),
    createOpportunity("progression", { strategicClass: "progression" }),
  ]);

  assertSelected(result.selectedOpportunity?.id, "progression");
  return result.appliedCriteria.join(", ");
}

function runActiveObjectiveAlignmentTest(): string {
  const result = compare(
    [
      createOpportunity("generic", { strategicClass: "investment" }),
      createOpportunity("aligned", {
        strategicClass: "investment",
        objectives: ["increase-compute-capacity"],
      }),
    ],
    { activeObjective: "increase-compute-capacity" }
  );

  assertSelected(result.selectedOpportunity?.id, "aligned");
  return result.appliedCriteria.join(", ");
}

function runComparableEtaTest(): string {
  const result = compare([
    createOpportunity("slow", {
      strategicClass: "progression",
      objectives: ["reach-world-daemon"],
      etaObjective: "reach-world-daemon",
      etaReduction: 120,
    }),
    createOpportunity("fast", {
      strategicClass: "progression",
      objectives: ["reach-world-daemon"],
      etaObjective: "reach-world-daemon",
      etaReduction: 300,
    }),
  ]);

  assertSelected(result.selectedOpportunity?.id, "fast");
  return result.appliedCriteria.join(", ");
}

function runDifferentEtaObjectivesTest(): string {
  const result = compare([
    createOpportunity("daemon", {
      strategicClass: "progression",
      etaObjective: "reach-world-daemon",
      etaReduction: 300,
    }),
    createOpportunity("bitnode", {
      strategicClass: "progression",
      etaObjective: "complete-bitnode",
      etaReduction: 600,
    }),
  ]);

  assertEqual(result.status, "ambiguous", "Expected incompatible ETA targets to abstain.");
  assertSkipped(result.skippedCriteria, "ETA impacts target different");
  return result.ambiguityReason ?? result.diagnostic;
}

function runCompatibleEfficiencyTest(): string {
  const result = compare([
    createOpportunity("less-efficient", {
      strategicClass: "investment",
      efficiency: createEfficiency(1),
    }),
    createOpportunity("more-efficient", {
      strategicClass: "investment",
      efficiency: createEfficiency(2),
    }),
  ]);

  assertSelected(result.selectedOpportunity?.id, "more-efficient");
  return result.appliedCriteria.join(", ");
}

function runDifferentMetricUnitsTest(): string {
  const result = compare([
    createOpportunity("gb", {
      strategicClass: "investment",
      efficiency: createEfficiency(2, "GB-per-dollar"),
    }),
    createOpportunity("rep", {
      strategicClass: "investment",
      efficiency: createEfficiency(5, "rep-per-dollar"),
    }),
  ]);

  assertEqual(result.status, "ambiguous", "Expected unit mismatch to remain ambiguous.");
  assertSkipped(result.skippedCriteria, "no common compatible efficiency");
  return result.ambiguityReason ?? result.diagnostic;
}

function runIncompatibleMetricHorizonsTest(): string {
  const result = compare([
    createOpportunity("short", {
      strategicClass: "investment",
      efficiency: createEfficiency(2, "GB-per-dollar", 60),
    }),
    createOpportunity("long", {
      strategicClass: "investment",
      efficiency: createEfficiency(4, "GB-per-dollar", 120),
    }),
  ]);

  assertEqual(result.status, "ambiguous", "Expected horizon mismatch to remain ambiguous.");
  assertSkipped(result.skippedCriteria, "no common compatible efficiency");
  return result.ambiguityReason ?? result.diagnostic;
}

function runCompleteTieTest(): string {
  const result = compare([
    createOpportunity("a", {
      strategicClass: "investment",
      efficiency: createEfficiency(2),
    }),
    createOpportunity("b", {
      strategicClass: "investment",
      efficiency: createEfficiency(2),
    }),
  ]);

  assertEqual(result.status, "ambiguous", "Expected complete tie to remain ambiguous.");
  return result.ambiguityReason ?? result.diagnostic;
}

function runReversedOpportunityOrderTest(): string {
  const first = compare([
    createOpportunity("a", { strategicClass: "investment", efficiency: createEfficiency(1) }),
    createOpportunity("b", { strategicClass: "investment", efficiency: createEfficiency(3) }),
  ]);
  const second = compare([
    createOpportunity("b", { strategicClass: "investment", efficiency: createEfficiency(3) }),
    createOpportunity("a", { strategicClass: "investment", efficiency: createEfficiency(1) }),
  ]);

  assertEqual(first.selectedOpportunity?.id, second.selectedOpportunity?.id, "Expected same selected opportunity.");
  assertEqual(first.candidatesByCriterion.map((entry) => entry.opportunityIds.join(",")).join("|"), second.candidatesByCriterion.map((entry) => entry.opportunityIds.join(",")).join("|"), "Expected deterministic diagnostics.");
  return `selected ${first.selectedOpportunity?.id}`;
}

function runReversedEvaluatorOrderTest(): string {
  const alpha = createEvaluator("alpha", "hacknet", createOpportunity("alpha", {
    domain: "hacknet",
    strategicClass: "investment",
    efficiency: createEfficiency(2),
  }));
  const beta = createEvaluator("beta", "infrastructure", createOpportunity("beta", {
    domain: "infrastructure",
    strategicClass: "investment",
    efficiency: createEfficiency(5),
  }));
  const first = evaluateCycle([alpha, beta]);
  const second = evaluateCycle([beta, alpha]);

  assertEqual(first.selectedDecision?.opportunityId, second.selectedDecision?.opportunityId, "Expected evaluator order not to affect selection.");
  assertEqual(first.selectedDecision?.opportunityId, "beta", "Expected beta to win by efficiency.");
  return `selected ${first.selectedDecision?.opportunityId}`;
}

function runMissingMetricsTest(): string {
  const result = compare([
    createOpportunity("a", { strategicClass: "investment" }),
    createOpportunity("b", { strategicClass: "investment" }),
  ]);

  assertEqual(result.status, "ambiguous", "Expected missing metrics to preserve ambiguity.");
  assertSkipped(result.skippedCriteria, "lacks a measured ETA reduction");
  assertSkipped(result.skippedCriteria, "no common compatible efficiency");
  return result.ambiguityReason ?? result.diagnostic;
}

function runNoObjectiveAlignmentTest(): string {
  const result = compare(
    [
      createOpportunity("a", { strategicClass: "investment" }),
      createOpportunity("b", { strategicClass: "investment" }),
    ],
    { activeObjective: "increase-faction-reputation" }
  );

  assertEqual(result.status, "ambiguous", "Expected no aligned candidate to remain ambiguous.");
  assertSkipped(result.skippedCriteria, "no candidate contributes");
  return result.ambiguityReason ?? result.diagnostic;
}

function runRequiredTieTest(): string {
  const result = compare([
    createOpportunity("required-a", { strategicClass: "required" }),
    createOpportunity("required-b", { strategicClass: "required" }),
    createOpportunity("investment", { strategicClass: "investment", efficiency: createEfficiency(99) }),
  ]);

  assertEqual(result.status, "ambiguous", "Expected required tie to remain ambiguous.");
  assertEqual(result.candidatesByCriterion[0]?.opportunityIds.join(","), "required-a,required-b", "Expected required candidates to remain.");
  return result.ambiguityReason ?? result.diagnostic;
}

function runComparisonResultPreservedTest(): string {
  const result = evaluateCycle([
    createEvaluator("a", "hacknet", createOpportunity("a", {
      domain: "hacknet",
      strategicClass: "investment",
      efficiency: createEfficiency(1),
    })),
    createEvaluator("b", "infrastructure", createOpportunity("b", {
      domain: "infrastructure",
      strategicClass: "investment",
      efficiency: createEfficiency(3),
    })),
  ]);

  assertEqual(result.status, "selected", "Expected selected cycle.");
  assertEqual(result.comparisonResult?.status, "selected", "Expected comparison result to be preserved.");
  assertEqual(result.comparisonResult?.selectedOpportunity?.id, "b", "Expected comparison-selected opportunity.");
  return result.comparisonResult?.diagnostic ?? "comparison result preserved";
}

function runNoRuntimeCallsTest(): string {
  const calls = {
    executor: 0,
    manager: 0,
    engine: 0,
  };
  const opportunity = {
    ...createOpportunity("runtime", { strategicClass: "investment", efficiency: createEfficiency(5) }),
    execute: () => {
      calls.executor++;
    },
    runManager: () => {
      calls.manager++;
    },
    runEngine: () => {
      calls.engine++;
    },
  };

  compare([
    opportunity,
    createOpportunity("other", { strategicClass: "investment", efficiency: createEfficiency(1) }),
  ]);

  assertEqual(calls.executor, 0, "Expected no executor call.");
  assertEqual(calls.manager, 0, "Expected no manager call.");
  assertEqual(calls.engine, 0, "Expected no engine call.");
  return "policy inspected metadata only";
}

function runInfrastructureMetadataTest(): string {
  const ns = createInfrastructureNs();
  const evaluator = new InfrastructureStrategicOpportunityEvaluator(ns);
  const result = evaluator.evaluate(createContext());
  const opportunity = result.executableOpportunities[0];

  if (!opportunity) {
    throw new Error("Expected infrastructure opportunity.");
  }

  assertEqual(opportunity.strategicClass, "investment", "Expected infrastructure opportunity class.");

  if (!opportunity.objectives?.includes("increase-compute-capacity")) {
    throw new Error("Expected compute-capacity objective metadata.");
  }

  const metric = opportunity.efficiencyMetrics?.[0];

  if (!metric || metric.type !== "ram-gain-per-money" || metric.unit !== "GB-per-dollar") {
    throw new Error("Expected typed RAM efficiency metric.");
  }

  return `${opportunity.strategicClass} ${metric.type}`;
}

function compare(
  opportunities: StrategicOpportunity[],
  overrides: Partial<StrategicEvaluationContext> = {}
) {
  return new LexicographicStrategicComparisonPolicy().compare(
    createContext(overrides),
    opportunities
  );
}

function evaluateCycle(evaluators: StrategicOpportunityEvaluator[]) {
  return new AdvisoryStrategicDecisionEngine().evaluate(createContext(), evaluators);
}

function createContext(
  overrides: Partial<StrategicEvaluationContext> = {}
): StrategicEvaluationContext {
  return {
    availableMoney: 100_000,
    financialReserve: 10_000,
    horizonSeconds: 3_600,
    ...overrides,
  };
}

type OpportunityOptions = {
  domain?: StrategicDomain;
  strategicClass?: StrategicClass;
  objectives?: StrategicObjective[];
  etaObjective?: StrategicObjective;
  etaReduction?: number;
  efficiency?: StrategicEfficiencyMetric;
};

function createOpportunity(
  id: string,
  options: OpportunityOptions
): StrategicOpportunity {
  return {
    id,
    domain: options.domain ?? "infrastructure",
    title: `Opportunity ${id}`,
    cost: 1_000,
    expectedValue: 2_000,
    horizonSeconds: 3_600,
    impact: {
      ramGain: options.domain === "infrastructure" || !options.domain ? 16 : undefined,
    },
    reason: `Reason for ${id}`,
    strategicClass: options.strategicClass,
    objectives: options.objectives,
    etaImpact: options.etaObjective
      ? {
          objective: options.etaObjective,
          baselineEtaSeconds: 10_000,
          projectedEtaSeconds: 10_000 - (options.etaReduction ?? 0),
          reductionSeconds: options.etaReduction,
          confidence: "estimated",
          explanation: "test ETA impact",
        }
      : undefined,
    efficiencyMetrics: options.efficiency ? [options.efficiency] : undefined,
  };
}

function createEfficiency(
  value: number,
  unit = "GB-per-dollar",
  horizonSeconds = 3_600
): StrategicEfficiencyMetric {
  return {
    type: "ram-gain-per-money",
    value,
    unit,
    horizonSeconds,
    explanation: "test efficiency",
  };
}

function createEvaluator(
  id: string,
  domain: StrategicDomain,
  opportunity: StrategicOpportunity
): StrategicOpportunityEvaluator {
  return {
    id,
    domain,
    evaluate: () => createEvaluationResult(id, domain, [opportunity]),
  };
}

function createEvaluationResult(
  evaluatorId: string,
  domain: StrategicDomain,
  executableOpportunities: StrategicOpportunity[]
): StrategicEvaluationResult {
  return {
    evaluatorId,
    domain,
    status: executableOpportunities.length > 0 ? "completed" : "no-opportunity",
    executableOpportunities,
    theoreticalOpportunities: [],
    skippedReason: null,
    diagnostic: "test evaluator",
    errors: [],
  };
}

interface FakeInfrastructureNs extends NS {
  executionCount: () => number;
}

function createInfrastructureNs(): FakeInfrastructureNs {
  let executionCount = 0;

  return {
    args: [],
    scan: (server: string) => {
      if (server === "home") return ["n00dles"];
      return ["home"];
    },
    hasRootAccess: () => true,
    getServerMaxRam: (server: string) => {
      if (server === "home") return 64;
      if (server === "n00dles") return 16;
      return 0;
    },
    getServerMoneyAvailable: () => 100_000,
    executionCount: () => executionCount,
    killall: () => {
      executionCount++;
      return true;
    },
    cloud: {
      getServerNames: () => [],
      getServerLimit: () => 25,
      getRamLimit: () => 16,
      getServerCost: (serverRam: number) => serverRam * 1_000,
      getServerUpgradeCost: (_server: string, serverRam: number) => serverRam * 1_000,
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

function assertSelected(actual: string | undefined, expected: string): void {
  assertEqual(actual, expected, `Expected ${expected} to be selected.`);
}

function assertSkipped(skippedCriteria: string[], expectedFragment: string): void {
  if (!skippedCriteria.some((entry) => entry.includes(expectedFragment))) {
    throw new Error(`Expected skipped criteria to include ${expectedFragment}.`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
  }
}
