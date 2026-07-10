import type { NS } from "@ns";
import { InfrastructureStrategicOpportunityEvaluator } from "../infrastructure/infrastructure-strategic-opportunity-evaluator";
import { AdvisoryStrategicDecisionEngine } from "../strategy/strategic-decision-engine";
import type {
  StrategicDomain,
  StrategicEvaluationContext,
  StrategicOpportunity,
} from "../strategy/strategic-decision";
import type {
  StrategicEvaluationResult,
  StrategicOpportunityEvaluator,
} from "../strategy/strategic-evaluator";

type TestCase = {
  name: string;
  run: () => void;
};

export async function main(ns: NS): Promise<void> {
  const tests: TestCase[] = [
    { name: "no evaluators", run: runNoEvaluatorsTest },
    { name: "evaluator without opportunity", run: runNoOpportunityEvaluatorTest },
    { name: "single executable opportunity", run: runSingleExecutableOpportunityTest },
    { name: "theoretical only", run: runTheoreticalOnlyTest },
    { name: "multiple executable domains", run: runMultipleExecutableDomainsTest },
    { name: "multiple executable order-independent", run: runOrderIndependentAmbiguityTest },
    { name: "evaluator error", run: runEvaluatorErrorTest },
    { name: "evaluator error with opportunity", run: runErrorWithOtherOpportunityTest },
    { name: "decision traceability", run: runTraceabilityTest },
    { name: "no executor manager engine calls", run: runNoRuntimeCallsTest },
    { name: "deterministic result", run: runDeterministicResultTest },
    { name: "infrastructure evaluator adaptation", run: runInfrastructureEvaluatorAdaptationTest },
  ];

  let failures = 0;

  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] strategic-decision-engine: ${test.name}`);
    } catch (error) {
      failures++;
      const message = error instanceof Error ? error.message : String(error);
      ns.tprint(`[TEST][FAIL] strategic-decision-engine: ${test.name} | ${message}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} strategic decision engine test(s) failed.`);
  }

  ns.tprint("Strategic decision engine regression test passed.");
}

function runNoEvaluatorsTest(): void {
  const result = evaluate([]);

  assertEqual(result.status, "no-opportunity", "Expected no-opportunity status.");
  assertEqual(result.executableOpportunityCount, 0, "Expected no executable opportunities.");
  assertNull(result.selectedDecision, "Expected no selected decision.");
}

function runNoOpportunityEvaluatorTest(): void {
  const result = evaluate([createNoOpportunityEvaluator("infra", "infrastructure")]);

  assertEqual(result.status, "no-opportunity", "Expected no-opportunity status.");
  assertEqual(result.evaluatorResults[0]?.skippedReason, "nothing useful", "Expected skipped reason.");
}

function runSingleExecutableOpportunityTest(): void {
  const opportunity = createOpportunity("infra-1", "infrastructure");
  const result = evaluate([createExecutableEvaluator("infra", "infrastructure", opportunity)]);

  assertEqual(result.status, "selected", "Expected selected status.");
  assertEqual(result.executableOpportunityCount, 1, "Expected one executable opportunity.");
  assertEqual(result.selectedDecision?.opportunityId, opportunity.id, "Expected selected opportunity trace.");
}

function runTheoreticalOnlyTest(): void {
  const result = evaluate([
    createTheoreticalEvaluator("infra", "infrastructure", createOpportunity("infra-theory", "infrastructure")),
  ]);

  assertEqual(result.status, "no-opportunity", "Expected theoretical-only cycle to be no-opportunity.");
  assertEqual(result.evaluatorResults[0]?.theoreticalOpportunities.length, 1, "Expected theoretical opportunity.");
  assertNull(result.selectedDecision, "Expected no selected decision.");
}

function runMultipleExecutableDomainsTest(): void {
  const result = evaluate([
    createExecutableEvaluator("infra", "infrastructure", createOpportunity("infra-1", "infrastructure")),
    createExecutableEvaluator("hacknet", "hacknet", createOpportunity("hacknet-1", "hacknet")),
  ]);

  assertEqual(result.status, "ambiguous", "Expected ambiguous status.");
  assertEqual(result.executableOpportunityCount, 2, "Expected two executable opportunities.");
  assertNull(result.selectedDecision, "Expected no selected decision.");
}

function runOrderIndependentAmbiguityTest(): void {
  const infra = createExecutableEvaluator("infra", "infrastructure", createOpportunity("infra-1", "infrastructure"));
  const hacknet = createExecutableEvaluator("hacknet", "hacknet", createOpportunity("hacknet-1", "hacknet"));
  const first = evaluate([infra, hacknet]);
  const second = evaluate([hacknet, infra]);

  assertEqual(first.status, "ambiguous", "Expected first run to be ambiguous.");
  assertEqual(second.status, "ambiguous", "Expected second run to be ambiguous.");
  assertEqual(
    first.ambiguityReasons.join("|"),
    second.ambiguityReasons.join("|"),
    "Expected ambiguity reasons to be deterministic."
  );
}

function runEvaluatorErrorTest(): void {
  const result = evaluate([createThrowingEvaluator("broken", "programs")]);

  assertEqual(result.status, "evaluation-failed", "Expected evaluation-failed status.");
  assertEqual(result.errors.length, 1, "Expected one error.");
  assertEqual(result.errors[0]?.domain, "programs", "Expected error domain to be preserved.");
}

function runErrorWithOtherOpportunityTest(): void {
  const result = evaluate([
    createThrowingEvaluator("broken", "programs"),
    createExecutableEvaluator("infra", "infrastructure", createOpportunity("infra-1", "infrastructure")),
  ]);

  assertEqual(result.status, "evaluation-failed", "Expected errors to take global precedence.");
  assertEqual(result.executableOpportunityCount, 1, "Expected successful evaluator result to be preserved.");
  assertNull(result.selectedDecision, "Expected no selected decision when any evaluator fails.");
}

function runTraceabilityTest(): void {
  const opportunity = createOpportunity("infra-trace", "infrastructure");
  const result = evaluate([createExecutableEvaluator("infra", "infrastructure", opportunity)]);
  const decision = result.selectedDecision;

  if (!decision) {
    throw new Error("Expected selected decision.");
  }

  assertEqual(decision.cycleId, result.cycleId, "Expected decision cycle trace.");
  assertEqual(decision.sourceOpportunity.id, opportunity.id, "Expected source opportunity trace.");
  assertEqual(decision.domain, opportunity.domain, "Expected domain trace.");
  assertEqual(decision.cost, opportunity.cost, "Expected cost trace.");
  assertEqual(decision.impact.ramGain, opportunity.impact.ramGain, "Expected impact trace.");
  assertEqual(decision.originalReason, opportunity.reason, "Expected original explanation trace.");
}

function runNoRuntimeCallsTest(): void {
  const calls = {
    executor: 0,
    manager: 0,
    engine: 0,
  };
  const evaluator = {
    ...createExecutableEvaluator("infra", "infrastructure", createOpportunity("infra-1", "infrastructure")),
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

  evaluate([evaluator]);

  assertEqual(calls.executor, 0, "Expected no executor calls.");
  assertEqual(calls.manager, 0, "Expected no manager calls.");
  assertEqual(calls.engine, 0, "Expected no engine calls.");
}

function runDeterministicResultTest(): void {
  const evaluators = [
    createNoOpportunityEvaluator("none", "programs"),
    createExecutableEvaluator("infra", "infrastructure", createOpportunity("infra-1", "infrastructure")),
  ];
  const first = evaluate(evaluators);
  const second = evaluate(evaluators);

  assertEqual(getCycleSignature(first), getCycleSignature(second), "Expected identical cycle results.");
}

function runInfrastructureEvaluatorAdaptationTest(): void {
  const ns = createInfrastructureNs();
  const evaluator = new InfrastructureStrategicOpportunityEvaluator(ns);
  const result = evaluate([evaluator]);

  assertEqual(result.status, "selected", "Expected infrastructure opportunity to be selected.");
  assertEqual(result.evaluatorResults[0]?.domain, "infrastructure", "Expected infrastructure result domain.");
  assertEqual(
    result.evaluatorResults[0]?.executableOpportunities.length,
    1,
    "Expected one executable infrastructure opportunity."
  );
  assertEqual(ns.executionCount(), 0, "Expected infrastructure evaluator not to execute anything.");
}

function evaluate(evaluators: StrategicOpportunityEvaluator[]) {
  return new AdvisoryStrategicDecisionEngine().evaluate(createContext(), evaluators);
}

function createContext(): StrategicEvaluationContext {
  return {
    availableMoney: 100_000,
    financialReserve: 10_000,
    horizonSeconds: 3_600,
  };
}

function createOpportunity(id: string, domain: StrategicDomain): StrategicOpportunity {
  return {
    id,
    domain,
    title: `Opportunity ${id}`,
    cost: 10_000,
    expectedValue: 20_000,
    horizonSeconds: 3_600,
    impact: {
      ramGain: domain === "infrastructure" ? 16 : undefined,
      moneyGain: domain === "hacknet" ? 20_000 : undefined,
    },
    reason: `Reason for ${id}`,
  };
}

function createExecutableEvaluator(
  id: string,
  domain: StrategicDomain,
  opportunity: StrategicOpportunity
): StrategicOpportunityEvaluator {
  return {
    id,
    domain,
    evaluate: () => createEvaluationResult(id, domain, [opportunity], [], null),
  };
}

function createTheoreticalEvaluator(
  id: string,
  domain: StrategicDomain,
  opportunity: StrategicOpportunity
): StrategicOpportunityEvaluator {
  return {
    id,
    domain,
    evaluate: () => createEvaluationResult(id, domain, [], [opportunity], null),
  };
}

function createNoOpportunityEvaluator(id: string, domain: StrategicDomain): StrategicOpportunityEvaluator {
  return {
    id,
    domain,
    evaluate: () => createEvaluationResult(id, domain, [], [], "nothing useful"),
  };
}

function createThrowingEvaluator(id: string, domain: StrategicDomain): StrategicOpportunityEvaluator {
  return {
    id,
    domain,
    evaluate: () => {
      throw new Error(`boom from ${id}`);
    },
  };
}

function createEvaluationResult(
  evaluatorId: string,
  domain: StrategicDomain,
  executableOpportunities: StrategicOpportunity[],
  theoreticalOpportunities: StrategicOpportunity[],
  skippedReason: string | null
): StrategicEvaluationResult {
  return {
    evaluatorId,
    domain,
    status: executableOpportunities.length > 0 || theoreticalOpportunities.length > 0
      ? "completed"
      : "no-opportunity",
    executableOpportunities,
    theoreticalOpportunities,
    skippedReason,
    diagnostic: skippedReason ?? "ok",
    errors: [],
  };
}

function getCycleSignature(result: {
  cycleId: string;
  status: string;
  executableOpportunityCount: number;
  selectedDecision: { opportunityId: string } | null;
  evaluatorResults: StrategicEvaluationResult[];
}): string {
  return [
    result.cycleId,
    result.status,
    result.executableOpportunityCount,
    result.selectedDecision?.opportunityId ?? "none",
    result.evaluatorResults.map((entry) => `${entry.domain}:${entry.status}`).join(","),
  ].join("|");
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

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
  }
}

function assertNull(value: unknown, message: string): void {
  if (value !== null) {
    throw new Error(message);
  }
}
