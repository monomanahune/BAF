import type { NS } from "@ns";
import {
  createStrategicDecision,
  type StrategicDecision,
  type StrategicEvaluationContext,
  type StrategicOpportunity,
} from "../strategy/strategic-decision";
import type { StrategicDecisionCycleResult } from "../strategy/strategic-evaluator";
import {
  StrategicExecutionReadinessEvaluator,
  type StrategicExecutionReadinessCondition,
  type StrategicExecutionReadinessSnapshot,
} from "../strategy/strategic-execution-readiness";

type TestCase = {
  readonly name: string;
  readonly run: () => string;
};

const SELECTED_AT = 1000;
const OBSERVED_AT = 1500;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "ready when valid fresh affordable satisfied", run: runReadyTest },
    { name: "waiting condition", run: runWaitingConditionTest },
    { name: "blocked condition", run: runBlockedConditionTest },
    { name: "unknown condition blocks and is preserved", run: runUnknownConditionTest },
    { name: "insufficient spendable budget", run: runInsufficientBudgetTest },
    { name: "stale decision", run: runStaleDecisionTest },
    { name: "cycle without selected decision", run: runNoSelectedDecisionTest },
    { name: "decision id mismatch", run: runDecisionIdMismatchTest },
    { name: "strategic goal mismatch", run: runGoalMismatchTest },
    { name: "strategic objective mismatch", run: runObjectiveMismatchTest },
    { name: "invalid opportunity trace", run: runInvalidOpportunityTraceTest },
    { name: "status precedence", run: runStatusPrecedenceTest },
    { name: "condition order does not change verdict", run: runConditionOrderTest },
    { name: "inputs are not mutated", run: runInputImmutabilityTest },
    { name: "deterministic result", run: runDeterministicResultTest },
  ];
  let failures = 0;

  for (const test of tests) {
    try {
      const reason = test.run();
      ns.tprint(`[TEST][PASS] strategic-execution-readiness: ${test.name} | ${reason}`);
    } catch (error) {
      failures++;
      const message = error instanceof Error ? error.message : String(error);
      ns.tprint(`[TEST][FAIL] strategic-execution-readiness: ${test.name} | ${message}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} strategic execution readiness test(s) failed.`);
  }

  ns.tprint(`[TEST] Strategic execution readiness: ${tests.length}/${tests.length} PASS.`);
}

function runReadyTest(): string {
  const result = evaluate();
  assertEqual(result.status, "ready", "Expected ready.");
  assertEqual(result.spendableBudget, 900, "Expected spendable budget.");
  assertEqual(result.requiredCost, 500, "Expected required cost.");
  assertEqual(result.satisfiedConditions.length, 1, "Expected satisfied condition.");
  return result.explanation;
}

function runWaitingConditionTest(): string {
  const result = evaluate({
    conditions: [condition("cooldown", "waiting")],
  });
  assertEqual(result.status, "waiting", "Expected waiting.");
  assertEqual(result.waitingConditions.length, 1, "Expected waiting condition.");
  return result.explanation;
}

function runBlockedConditionTest(): string {
  const result = evaluate({
    conditions: [condition("domain-blocker", "blocked")],
  });
  assertEqual(result.status, "blocked", "Expected blocked.");
  assertEqual(result.blockedConditions.length, 1, "Expected blocked condition.");
  return result.explanation;
}

function runUnknownConditionTest(): string {
  const result = evaluate({
    conditions: [condition("missing-fact", "unknown")],
  });
  assertEqual(result.status, "blocked", "Expected unknown to block.");
  assertEqual(result.unknownConditions.length, 1, "Expected unknown condition preserved.");
  return result.explanation;
}

function runInsufficientBudgetTest(): string {
  const result = evaluate({
    snapshotOverrides: {
      availableMoney: 550,
      financialReserve: 100,
    },
  });
  assertEqual(result.status, "blocked", "Expected blocked by affordability.");
  assertEqual(result.spendableBudget, 450, "Expected spendable budget after reserve.");
  return result.explanation;
}

function runStaleDecisionTest(): string {
  const result = evaluate({
    options: { maxDecisionAgeMs: 100 },
  });
  assertEqual(result.status, "stale", "Expected stale.");
  assertEqual(result.decisionAgeMs, 500, "Expected decision age.");
  return result.explanation;
}

function runNoSelectedDecisionTest(): string {
  const result = evaluate({
    cycleOverrides: {
      status: "no-opportunity",
      selectedDecision: null,
    },
  });
  assertEqual(result.status, "invalid", "Expected invalid.");
  assertValidation(result, "selectedDecision");
  return result.explanation;
}

function runDecisionIdMismatchTest(): string {
  const result = evaluate({
    snapshotOverrides: { decisionId: "other-decision" },
  });
  assertEqual(result.status, "invalid", "Expected invalid decision id.");
  assertValidation(result, "snapshot.decisionId");
  return result.explanation;
}

function runGoalMismatchTest(): string {
  const result = evaluate({
    snapshotOverrides: { strategicGoal: "build-compute-capacity" },
  });
  assertEqual(result.status, "invalid", "Expected invalid goal.");
  assertValidation(result, "snapshot.strategicGoal");
  return result.explanation;
}

function runObjectiveMismatchTest(): string {
  const result = evaluate({
    snapshotOverrides: { activeObjective: "increase-money-income" },
  });
  assertEqual(result.status, "invalid", "Expected invalid objective.");
  assertValidation(result, "snapshot.activeObjective");
  return result.explanation;
}

function runInvalidOpportunityTraceTest(): string {
  const decision = decisionFixture();
  const invalidDecision = Object.freeze({
    ...decision,
    opportunityId: "wrong-opportunity",
  }) as StrategicDecision;
  const result = evaluate({
    decision: invalidDecision,
  });
  assertEqual(result.status, "invalid", "Expected invalid trace.");
  assertValidation(result, "selectedDecision.opportunityId");
  return result.explanation;
}

function runStatusPrecedenceTest(): string {
  const result = evaluate({
    options: { maxDecisionAgeMs: 100 },
    snapshotOverrides: {
      availableMoney: 1,
      financialReserve: 0,
      strategicGoal: "build-compute-capacity",
    },
    conditions: [
      condition("waiting", "waiting"),
      condition("blocked", "blocked"),
      condition("unknown", "unknown"),
    ],
  });
  assertEqual(result.status, "invalid", "Expected invalid to outrank stale and blocked.");
  return result.explanation;
}

function runConditionOrderTest(): string {
  const first = evaluate({
    conditions: [
      condition("waiting", "waiting"),
      condition("blocked", "blocked"),
      condition("unknown", "unknown"),
    ],
  });
  const second = evaluate({
    conditions: [
      condition("unknown", "unknown"),
      condition("blocked", "blocked"),
      condition("waiting", "waiting"),
    ],
  });
  assertEqual(first.status, second.status, "Expected same verdict.");
  assertEqual(first.status, "blocked", "Expected blocked precedence.");
  return `${first.status}/${second.status}`;
}

function runInputImmutabilityTest(): string {
  const decision = decisionFixture();
  const cycle = cycleFixture(decision);
  const snapshot = snapshotFixture(decision, {
    conditions: [condition("ready", "satisfied")],
  });
  const before = JSON.stringify({
    cycleStatus: cycle.status,
    decisionId: decision.id,
    snapshotDecisionId: snapshot.decisionId,
    conditions: snapshot.conditions.map((entry) => entry.id).join(","),
  });

  new StrategicExecutionReadinessEvaluator().evaluate(cycle, snapshot, {
    maxDecisionAgeMs: 1000,
    evaluatedAt: OBSERVED_AT,
  });

  const after = JSON.stringify({
    cycleStatus: cycle.status,
    decisionId: decision.id,
    snapshotDecisionId: snapshot.decisionId,
    conditions: snapshot.conditions.map((entry) => entry.id).join(","),
  });
  assertEqual(after, before, "Expected inputs to remain unchanged.");
  return "inputs unchanged";
}

function runDeterministicResultTest(): string {
  const first = evaluate();
  const second = evaluate();
  assertEqual(signature(first), signature(second), "Expected deterministic result.");
  return signature(first);
}

interface EvaluateOptions {
  readonly decision?: StrategicDecision;
  readonly cycleOverrides?: Partial<StrategicDecisionCycleResult<StrategicEvaluationContext>>;
  readonly snapshotOverrides?: Partial<StrategicExecutionReadinessSnapshot>;
  readonly conditions?: readonly StrategicExecutionReadinessCondition[];
  readonly options?: { readonly maxDecisionAgeMs?: number; readonly evaluatedAt?: number };
}

function evaluate(options: EvaluateOptions = {}) {
  const decision = options.decision ?? decisionFixture();
  const cycle = cycleFixture(decision, options.cycleOverrides);
  const conditions = options.conditions
    ?? options.snapshotOverrides?.conditions
    ?? [condition("ready", "satisfied")];
  const snapshot = snapshotFixture(decision, {
    ...options.snapshotOverrides,
    conditions,
  });

  return new StrategicExecutionReadinessEvaluator().evaluate(cycle, snapshot, {
    maxDecisionAgeMs: 1000,
    evaluatedAt: OBSERVED_AT,
    ...options.options,
  });
}

function decisionFixture(): StrategicDecision {
  return Object.freeze(createStrategicDecision({
    id: "decision-1",
    cycleId: "cycle-1",
    kind: "investment",
    opportunity: opportunityFixture(),
    status: "recommended",
  }));
}

function opportunityFixture(): StrategicOpportunity {
  return Object.freeze({
    id: "opportunity-1",
    domain: "infrastructure",
    title: "Buy compute",
    cost: 500,
    expectedValue: 1024,
    horizonSeconds: 3600,
    impact: Object.freeze({ ramGain: 1024 }),
    reason: "More compute capacity.",
    objectives: ["increase-compute-capacity"],
  });
}

function cycleFixture(
  decision: StrategicDecision,
  overrides: Partial<StrategicDecisionCycleResult<StrategicEvaluationContext>> = {}
): StrategicDecisionCycleResult<StrategicEvaluationContext> {
  return Object.freeze({
    cycleId: decision.cycleId,
    status: "selected",
    context: Object.freeze({
      availableMoney: 1000,
      financialReserve: 100,
      horizonSeconds: 3600,
      tacticalPhase: "bitnode-rush",
      strategicGoal: "complete-bitnode",
      activeObjective: "increase-compute-capacity",
    }),
    evaluatorResults: [],
    executableOpportunityCount: 1,
    selectedDecision: decision,
    comparisonResult: null,
    diagnostic: "Selected decision.",
    ambiguityReasons: [],
    errors: [],
    ...overrides,
  });
}

function snapshotFixture(
  decision: StrategicDecision,
  overrides: Partial<StrategicExecutionReadinessSnapshot> = {}
): StrategicExecutionReadinessSnapshot {
  return Object.freeze({
    observedAt: OBSERVED_AT,
    decisionId: decision.id,
    decisionSelectedAt: SELECTED_AT,
    strategicGoal: "complete-bitnode",
    activeObjective: "increase-compute-capacity",
    availableMoney: 1000,
    financialReserve: 100,
    tacticalPhase: "bitnode-rush",
    conditions: Object.freeze([condition("ready", "satisfied")]),
    warnings: Object.freeze([]),
    ...overrides,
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

function assertValidation(
  result: { readonly validationErrors: readonly { readonly field: string }[] },
  field: string
): void {
  if (!result.validationErrors.some((error) => error.field === field)) {
    throw new Error(`Expected validation error for ${field}.`);
  }
}

function signature(result: {
  readonly status: string;
  readonly decisionId: string | null;
  readonly decisionAgeMs: number | null;
  readonly spendableBudget: number;
  readonly requiredCost: number | null;
  readonly validationErrors: readonly { readonly field: string }[];
}): string {
  return [
    result.status,
    result.decisionId ?? "none",
    result.decisionAgeMs ?? "none",
    result.spendableBudget,
    result.requiredCost ?? "none",
    result.validationErrors.map((error) => error.field).join(","),
  ].join("|");
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
  }
}
