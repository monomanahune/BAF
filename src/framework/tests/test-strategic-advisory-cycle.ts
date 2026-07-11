import type { NS } from "@ns";
import {
  createStrategicDecision,
  type StrategicDecision,
  type StrategicEvaluationContext,
  type StrategicGoal,
  type StrategicOpportunity,
} from "../strategy/strategic-decision";
import type {
  StrategicDecisionCycleResult,
  StrategicDecisionEngine,
  StrategicEvaluationResult,
  StrategicOpportunityEvaluator,
} from "../strategy/strategic-evaluator";
import {
  StrategicAdvisoryCycle,
  type StrategicObjectiveCycleRunner,
  type StrategicAdvisoryCycleResult,
} from "../strategy/strategic-advisory-cycle";
import type {
  StrategicExecutionReadinessEvaluatorRunner,
} from "../strategy/strategic-advisory-cycle";
import type {
  StrategicExecutionReadinessCondition,
  StrategicExecutionReadinessResult,
  StrategicExecutionReadinessSnapshot,
} from "../strategy/strategic-execution-readiness";
import type {
  StrategicObjectiveCandidate,
  StrategicObjectiveResolution,
} from "../strategy/strategic-objective";
import type {
  StrategicObjectiveCycleResult,
} from "../strategy/strategic-objective-cycle";

type TestCase = {
  readonly name: string;
  readonly run: () => string;
};

interface TestSnapshot {
  readonly marker: string;
}

interface TestContext extends StrategicEvaluationContext {
  readonly marker?: string;
}

const GOAL: StrategicGoal = "complete-bitnode";

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "objective selected decision selected readiness ready", run: runReadyFlowTest },
    { name: "objective no-objective", run: () => runObjectiveShortCircuitTest("no-objective") },
    { name: "objective ambiguous", run: () => runObjectiveShortCircuitTest("ambiguous") },
    { name: "decision no-opportunity", run: () => runDecisionUnavailableTest("no-opportunity") },
    { name: "decision ambiguous", run: () => runDecisionUnavailableTest("ambiguous") },
    { name: "selected decision without readiness snapshot", run: runReadinessNotEvaluatedTest },
    { name: "readiness waiting", run: () => runNotReadyTest("waiting") },
    { name: "readiness blocked", run: () => runNotReadyTest("blocked") },
    { name: "readiness stale", run: () => runNotReadyTest("stale") },
    { name: "readiness invalid", run: () => runNotReadyTest("invalid") },
    { name: "objective invocation failure", run: runObjectiveInvocationFailureTest },
    { name: "objective source or resolver failed result", run: runObjectiveFailedResultTest },
    { name: "strategic evaluator failure result", run: runStrategicEvaluatorFailureTest },
    { name: "readiness evaluator exception", run: runReadinessExceptionTest },
    { name: "nested results preserved", run: runNestedResultPreservationTest },
    { name: "deterministic call order", run: runCallOrderTest },
    { name: "short-circuit skips later stages", run: runShortCircuitCallTest },
    { name: "deterministic result", run: runDeterministicResultTest },
  ];
  let failures = 0;

  for (const test of tests) {
    try {
      const reason = test.run();
      ns.tprint(`[TEST][PASS] strategic-advisory-cycle: ${test.name} | ${reason}`);
    } catch (error) {
      failures++;
      const message = error instanceof Error ? error.message : String(error);
      ns.tprint(`[TEST][FAIL] strategic-advisory-cycle: ${test.name} | ${message}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} strategic advisory cycle test(s) failed.`);
  }

  ns.tprint(`[TEST] Strategic advisory cycle: ${tests.length}/${tests.length} PASS.`);
}

function runReadyFlowTest(): string {
  const calls: string[] = [];
  const result = runCycle({ calls });

  assertEqual(result.status, "ready", "Expected ready.");
  assertEqual(result.stoppedAt, "complete", "Expected complete stage.");
  assertEqual(result.readinessResult?.status, "ready", "Expected ready readiness.");
  assertEqual(calls.join(">"), "objective>decision>readiness", "Expected ordered calls.");
  return result.explanation;
}

function runObjectiveShortCircuitTest(
  status: "no-objective" | "ambiguous"
): string {
  const calls: string[] = [];
  const result = runCycle({
    calls,
    objectiveResult: objectiveResult(status),
  });

  assertEqual(result.status, "objective-unresolved", "Expected objective-unresolved.");
  assertEqual(result.stoppedAt, "objective", "Expected objective stage.");
  assertEqual(result.decisionResult, null, "Expected no decision result.");
  assertEqual(result.readinessResult, null, "Expected no readiness result.");
  assertEqual(calls.join(">"), "objective", "Expected only objective call.");
  return result.explanation;
}

function runDecisionUnavailableTest(
  status: "no-opportunity" | "ambiguous"
): string {
  const calls: string[] = [];
  const result = runCycle({
    calls,
    decisionResult: decisionResult(status),
  });

  assertEqual(result.status, "decision-unavailable", "Expected decision-unavailable.");
  assertEqual(result.stoppedAt, "decision", "Expected decision stage.");
  assertEqual(result.readinessResult, null, "Expected no readiness result.");
  assertEqual(calls.join(">"), "objective>decision", "Expected objective and decision calls.");
  return result.explanation;
}

function runReadinessNotEvaluatedTest(): string {
  const calls: string[] = [];
  const result = runCycle({
    calls,
    readinessSnapshot: undefined,
  });

  assertEqual(result.status, "readiness-not-evaluated", "Expected readiness-not-evaluated.");
  assertEqual(result.stoppedAt, "readiness", "Expected readiness stage.");
  assertEqual(result.readinessResult, null, "Expected no readiness result.");
  assertEqual(calls.join(">"), "objective>decision", "Expected readiness not to run.");
  return result.warnings.join("; ");
}

function runNotReadyTest(
  status: "waiting" | "blocked" | "stale" | "invalid"
): string {
  const calls: string[] = [];
  const result = runCycle({
    calls,
    readinessResult: readinessResult(status),
  });

  assertEqual(result.status, "not-ready", "Expected not-ready.");
  assertEqual(result.stoppedAt, "readiness", "Expected readiness stage.");
  assertEqual(result.readinessResult?.status, status, `Expected ${status}.`);
  assertEqual(calls.join(">"), "objective>decision>readiness", "Expected all calls.");
  return result.explanation;
}

function runObjectiveInvocationFailureTest(): string {
  const calls: string[] = [];
  const result = runCycle({
    calls,
    objectiveThrows: new Error("objective exploded"),
  });

  assertEqual(result.status, "cycle-failed", "Expected cycle-failed.");
  assertEqual(result.stoppedAt, "objective", "Expected objective stage.");
  assertEqual(result.objectiveResult, null, "Expected no objective result.");
  assertEqual(result.errors[0]?.stage, "objective", "Expected objective error.");
  assertEqual(calls.join(">"), "objective", "Expected no later calls.");
  return result.errors[0]?.message ?? result.explanation;
}

function runObjectiveFailedResultTest(): string {
  const calls: string[] = [];
  const result = runCycle({
    calls,
    objectiveResult: objectiveResult("source-failed"),
  });

  assertEqual(result.status, "objective-unresolved", "Expected objective-unresolved.");
  assertEqual(result.objectiveResult?.status, "source-failed", "Expected preserved source failure.");
  assertEqual(calls.join(">"), "objective", "Expected no decision call.");
  return result.explanation;
}

function runStrategicEvaluatorFailureTest(): string {
  const calls: string[] = [];
  const result = runCycle({
    calls,
    decisionResult: decisionResult("evaluation-failed"),
  });

  assertEqual(result.status, "decision-unavailable", "Expected decision-unavailable.");
  assertEqual(result.decisionResult?.status, "evaluation-failed", "Expected preserved failure.");
  assertEqual(result.warnings[0], "test-evaluator: evaluator failed", "Expected evaluator warning.");
  assertEqual(calls.join(">"), "objective>decision", "Expected readiness not to run.");
  return result.explanation;
}

function runReadinessExceptionTest(): string {
  const calls: string[] = [];
  const result = runCycle({
    calls,
    readinessThrows: new Error("readiness exploded"),
  });

  assertEqual(result.status, "cycle-failed", "Expected cycle-failed.");
  assertEqual(result.stoppedAt, "readiness", "Expected readiness stage.");
  assertEqual(result.readinessResult, null, "Expected no readiness result.");
  assertEqual(result.errors[0]?.stage, "readiness", "Expected readiness error.");
  assertEqual(calls.join(">"), "objective>decision>readiness", "Expected readiness call.");
  return result.errors[0]?.message ?? result.explanation;
}

function runNestedResultPreservationTest(): string {
  const objective = objectiveResult("selected");
  const decision = decisionResult("selected");
  const readiness = readinessResult("ready");
  const result = runCycle({
    objectiveResult: objective,
    decisionResult: decision,
    readinessResult: readiness,
  });

  assertSame(result.objectiveResult, objective, "Expected exact objective result object.");
  assertSame(result.decisionResult, decision, "Expected exact decision result object.");
  assertSame(result.readinessResult, readiness, "Expected exact readiness result object.");
  return "nested result references preserved";
}

function runCallOrderTest(): string {
  const calls: string[] = [];
  runCycle({ calls });
  assertEqual(calls.join(">"), "objective>decision>readiness", "Expected deterministic order.");
  return calls.join(" > ");
}

function runShortCircuitCallTest(): string {
  const calls: string[] = [];
  runCycle({
    calls,
    decisionResult: decisionResult("ambiguous"),
    readinessThrows: new Error("readiness must not be called"),
  });
  assertEqual(calls.join(">"), "objective>decision", "Expected no readiness call.");
  return "readiness skipped after ambiguous decision";
}

function runDeterministicResultTest(): string {
  const first = runCycle();
  const second = runCycle();
  assertEqual(signature(first), signature(second), "Expected deterministic result.");
  return signature(first);
}

interface RunCycleOptions {
  readonly calls?: string[];
  readonly objectiveResult?: StrategicObjectiveCycleResult<TestContext>;
  readonly decisionResult?: StrategicDecisionCycleResult<TestContext>;
  readonly readinessResult?: StrategicExecutionReadinessResult;
  readonly readinessSnapshot?: StrategicExecutionReadinessSnapshot;
  readonly objectiveThrows?: Error;
  readonly decisionThrows?: Error;
  readonly readinessThrows?: Error;
}

function runCycle(
  options: RunCycleOptions = {}
): StrategicAdvisoryCycleResult<TestContext> {
  const calls = options.calls ?? [];
  const objective = options.objectiveResult ?? objectiveResult("selected");
  const decision = options.decisionResult ?? decisionResult("selected");
  const readiness = options.readinessResult ?? readinessResult("ready");
  const snapshot = "readinessSnapshot" in options
    ? options.readinessSnapshot
    : readinessSnapshot();

  return new StrategicAdvisoryCycle<TestSnapshot, TestContext>().run({
    goal: GOAL,
    objectiveSnapshot: Object.freeze({ marker: "snapshot" }),
    objectiveBaseContext: context(),
    objectiveCycle: objectiveCycle(calls, objective, options.objectiveThrows),
    decisionEngine: decisionEngine(calls, decision, options.decisionThrows),
    opportunityEvaluators: [noopEvaluator()],
    readinessEvaluator: readinessEvaluator(calls, readiness, options.readinessThrows),
    readinessSnapshot: snapshot,
    readinessOptions: { evaluatedAt: 1500 },
  });
}

function objectiveCycle(
  calls: string[],
  result: StrategicObjectiveCycleResult<TestContext>,
  thrown?: Error
): StrategicObjectiveCycleRunner<TestSnapshot, TestContext> {
  return {
    run: () => {
      calls.push("objective");
      if (thrown) {
        throw thrown;
      }
      return result;
    },
  };
}

function decisionEngine(
  calls: string[],
  result: StrategicDecisionCycleResult<TestContext>,
  thrown?: Error
): StrategicDecisionEngine<TestContext> {
  return {
    evaluate: () => {
      calls.push("decision");
      if (thrown) {
        throw thrown;
      }
      return result;
    },
  };
}

function readinessEvaluator(
  calls: string[],
  result: StrategicExecutionReadinessResult,
  thrown?: Error
): StrategicExecutionReadinessEvaluatorRunner<TestContext> {
  return {
    evaluate: () => {
      calls.push("readiness");
      if (thrown) {
        throw thrown;
      }
      return result;
    },
  };
}

function objectiveResult(
  status: StrategicObjectiveCycleResult<TestContext>["status"]
): StrategicObjectiveCycleResult<TestContext> {
  const candidate = objectiveCandidate();
  const selected = status === "selected";
  const resolution = selected || status === "no-objective" || status === "ambiguous" || status === "goal-completed"
    ? objectiveResolution(status === "selected" ? "selected" : status, candidate)
    : null;

  return Object.freeze({
    cycleId: "objective-cycle",
    status,
    goal: GOAL,
    sourceId: "test-source",
    snapshotMetadata: Object.freeze({ marker: "snapshot" }),
    candidates: Object.freeze([candidate]),
    sourceWarnings: Object.freeze(status === "source-failed" ? ["source warning"] : []),
    sourceDiagnostics: Object.freeze(["source diagnostic"]),
    unavailableFacts: Object.freeze([]),
    sourceExplanation: "source explanation",
    resolution,
    resolvedContext: selected
      ? Object.freeze({
        ...context(),
        strategicGoal: GOAL,
        activeObjective: "increase-compute-capacity",
      })
      : null,
    errors: Object.freeze(status === "source-failed"
      ? [{ stage: "source" as const, message: "source failed" }]
      : []),
    explanation: `${status} objective result`,
  });
}

function objectiveResolution(
  status: StrategicObjectiveResolution["status"],
  candidate: StrategicObjectiveCandidate
): StrategicObjectiveResolution {
  const selected = status === "selected";

  return Object.freeze({
    goal: GOAL,
    status,
    candidates: Object.freeze([candidate]),
    eligibleCandidates: Object.freeze(selected ? [candidate] : []),
    remainingCandidates: Object.freeze(selected ? [candidate] : []),
    excludedCandidates: Object.freeze([]),
    selectedCandidate: selected ? candidate : null,
    selectedObjective: selected ? candidate.objective : null,
    candidateSnapshots: Object.freeze([]),
    appliedCriteria: Object.freeze(["status"]),
    skippedCriteria: Object.freeze([]),
    ambiguityReason: status === "ambiguous" ? "two equivalent candidates" : null,
    diagnostic: `${status} resolution`,
    errors: Object.freeze([]),
  });
}

function decisionResult(
  status: StrategicDecisionCycleResult<TestContext>["status"]
): StrategicDecisionCycleResult<TestContext> {
  const decision = status === "selected" ? strategicDecision() : null;
  const failed = status === "evaluation-failed";
  const evaluationResults: StrategicEvaluationResult[] = failed
    ? [evaluationFailure()]
    : [];

  return {
    cycleId: "decision-cycle",
    status,
    context: context("increase-compute-capacity"),
    evaluatorResults: evaluationResults,
    executableOpportunityCount: status === "selected" ? 1 : status === "ambiguous" ? 2 : 0,
    selectedDecision: decision,
    comparisonResult: null,
    diagnostic: `${status} decision result`,
    ambiguityReasons: status === "ambiguous" ? ["two executable opportunities"] : [],
    errors: failed
      ? [{
        evaluatorId: "test-evaluator",
        domain: "infrastructure",
        message: "evaluator failed",
      }]
      : [],
  };
}

function evaluationFailure(): StrategicEvaluationResult {
  return {
    evaluatorId: "test-evaluator",
    domain: "infrastructure",
    status: "failed",
    executableOpportunities: [],
    theoreticalOpportunities: [],
    skippedReason: null,
    diagnostic: "test evaluator failed",
    errors: [{
      evaluatorId: "test-evaluator",
      domain: "infrastructure",
      message: "evaluator failed",
    }],
  };
}

function readinessResult(
  status: StrategicExecutionReadinessResult["status"]
): StrategicExecutionReadinessResult {
  return Object.freeze({
    status,
    decisionId: "decision-1",
    evaluatedAt: 1500,
    decisionAgeMs: 500,
    spendableBudget: 900,
    requiredCost: 500,
    satisfiedConditions: Object.freeze(status === "ready" ? [condition("ready", "satisfied")] : []),
    waitingConditions: Object.freeze(status === "waiting" ? [condition("waiting", "waiting")] : []),
    blockedConditions: Object.freeze(status === "blocked" ? [condition("blocked", "blocked")] : []),
    unknownConditions: Object.freeze([]),
    validationErrors: Object.freeze(status === "invalid"
      ? [{ field: "decisionId", message: "Invalid decision id." }]
      : []),
    warnings: Object.freeze(status === "ready" ? [] : [`readiness ${status}`]),
    explanation: `${status} readiness result`,
  });
}

function readinessSnapshot(): StrategicExecutionReadinessSnapshot {
  return Object.freeze({
    observedAt: 1500,
    decisionId: "decision-1",
    decisionSelectedAt: 1000,
    strategicGoal: GOAL,
    activeObjective: "increase-compute-capacity",
    availableMoney: 1000,
    financialReserve: 100,
    tacticalPhase: "bitnode-rush",
    conditions: Object.freeze([condition("ready", "satisfied")]),
    warnings: Object.freeze([]),
  });
}

function strategicDecision(): StrategicDecision {
  return Object.freeze(createStrategicDecision({
    id: "decision-1",
    cycleId: "decision-cycle",
    kind: "investment",
    opportunity: opportunity(),
    status: "recommended",
  }));
}

function opportunity(): StrategicOpportunity {
  return {
    id: "opportunity-1",
    domain: "infrastructure",
    title: "Test compute opportunity",
    cost: 500,
    expectedValue: 1024,
    horizonSeconds: 3600,
    impact: Object.freeze({ ramGain: 1024 }),
    reason: "Test opportunity.",
    strategicClass: "investment",
    objectives: ["increase-compute-capacity"],
  };
}

function objectiveCandidate(): StrategicObjectiveCandidate {
  return Object.freeze({
    id: "objective-candidate-1",
    objective: "increase-compute-capacity",
    goal: GOAL,
    status: "eligible",
    necessity: "mandatory",
    prerequisiteIds: Object.freeze([]),
    relevantRunStates: Object.freeze(["bitnode-rush"]),
    blockingConditions: Object.freeze([]),
    source: "test",
    evidence: Object.freeze(["test evidence"]),
    explanation: "Test objective candidate.",
  });
}

function condition(
  id: string,
  status: StrategicExecutionReadinessCondition["status"]
): StrategicExecutionReadinessCondition {
  return Object.freeze({
    id,
    kind: "test",
    status,
    source: "test",
    evidence: status,
    explanation: `${id} is ${status}.`,
  });
}

function context(activeObjective?: TestContext["activeObjective"]): TestContext {
  return Object.freeze({
    availableMoney: 1000,
    financialReserve: 100,
    horizonSeconds: 3600,
    tacticalPhase: "bitnode-rush",
    strategicGoal: GOAL,
    activeObjective,
    marker: "context",
  });
}

function noopEvaluator(): StrategicOpportunityEvaluator<TestContext> {
  return {
    id: "noop-evaluator",
    domain: "infrastructure",
    evaluate: () => ({
      evaluatorId: "noop-evaluator",
      domain: "infrastructure" as const,
      status: "no-opportunity" as const,
      executableOpportunities: [],
      theoreticalOpportunities: [],
      skippedReason: null,
      diagnostic: "not called by fake decision engine",
      errors: [],
    }),
  };
}

function signature(result: StrategicAdvisoryCycleResult<TestContext>): string {
  return [
    result.status,
    result.goal,
    result.stoppedAt,
    result.objectiveResult?.status ?? "none",
    result.decisionResult?.status ?? "none",
    result.readinessResult?.status ?? "none",
    result.warnings.join(","),
    result.errors.map((error) => `${error.stage}:${error.message}`).join(","),
  ].join("|");
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
  }
}

function assertSame<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(message);
  }
}
