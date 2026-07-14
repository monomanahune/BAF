import type { NS } from "@ns";
import { createStrategicDecision, type StrategicDecision, type StrategicEvaluationContext, type StrategicOpportunity } from "../strategy/strategic-decision";
import type { StrategicDecisionCycleResult } from "../strategy/strategic-evaluator";
import { StrategicExecutionReadinessEvaluator, type StrategicExecutionReadinessCondition, type StrategicExecutionReadinessSnapshot } from "../strategy/strategic-execution-readiness";
import { InMemoryStrategicRuntimeHistoryStore } from "../runtime-integration/strategic-runtime-history-store";
import { createDefaultStrategicRuntimeReadinessConfiguration, type StrategicRuntimeReadinessAssemblyResult } from "../runtime-integration/strategic-runtime-readiness-model";
import { StrategicRuntimeReadinessCoordinator } from "../runtime-integration/strategic-runtime-readiness-coordinator";
import type { StrategicRuntimeReadinessInputAssembler } from "../runtime-integration/strategic-runtime-readiness-input-assembler";
import type { StrategicRuntimeCycleRecord } from "../runtime-integration/strategic-runtime-model";

type TestCase = Readonly<{ name: string; run: () => void }>;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "no selected decision is not applicable and skips dependencies", run: testNotApplicable },
    { name: "selected decision invokes assembler once", run: testAssemblerCalled },
    { name: "complete snapshot invokes evaluator", run: testEvaluatorCalled },
    { name: "partial snapshot skips evaluator", run: () => testAssemblyMapping("partial", "input-unavailable") },
    { name: "unavailable snapshot skips evaluator", run: () => testAssemblyMapping("unavailable", "input-unavailable") },
    { name: "stale assembly maps to stale", run: () => testAssemblyMapping("stale", "stale") },
    { name: "invalid assembly maps to invalid", run: () => testAssemblyMapping("invalid", "invalid") },
    { name: "failed assembly maps to failed", run: () => testAssemblyMapping("failed", "failed") },
    { name: "ready maps to evaluated-ready", run: () => testReadinessMapping("ready", "evaluated-ready") },
    { name: "waiting maps to evaluated-not-ready", run: () => testReadinessMapping("waiting", "evaluated-not-ready") },
    { name: "blocked maps to evaluated-not-ready", run: () => testReadinessMapping("blocked", "evaluated-not-ready") },
    { name: "readiness stale maps to stale", run: testReadinessStale },
    { name: "goal mismatch remains nested invalid", run: testGoalMismatch },
    { name: "objective mismatch remains nested invalid", run: testObjectiveMismatch },
    { name: "nested readiness result is preserved", run: testNestedPreserved },
    { name: "history records readiness without mutating runtime record", run: testHistoryRecording },
    { name: "deterministic for identical inputs", run: testDeterminism },
    { name: "coordinator failure is isolated", run: testFailureIsolation },
  ];
  let failures = 0;

  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] strategic-runtime-readiness-coordinator: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] strategic-runtime-readiness-coordinator: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} strategic runtime readiness coordinator test(s) failed.`);
  }

  ns.tprint(`[TEST] strategic-runtime-readiness-coordinator: ${tests.length}/${tests.length} PASS.`);
}

function testNotApplicable(): void {
  let assemblerCalls = 0;
  let evaluatorCalls = 0;
  const coordinator = coordinatorFixture({
    now: [2_000],
    assembler: () => {
      assemblerCalls++;
      return assembly("complete");
    },
    evaluator: () => {
      evaluatorCalls++;
      return readiness("ready");
    },
  });
  const result = coordinator.evaluateIfApplicable(runtimeRecord(decisionFixture(), "completed-without-decision"), { runState: "bitnode-rush" });
  assertEqual(result.status, "not-applicable", "Expected not-applicable.");
  assertEqual(assemblerCalls, 0, "Assembler must not be called.");
  assertEqual(evaluatorCalls, 0, "Evaluator must not be called.");
}

function testAssemblerCalled(): void {
  let calls = 0;
  const coordinator = coordinatorFixture({
    now: [2_000, 2_001],
    assembler: () => {
      calls++;
      return assembly("partial");
    },
  });
  coordinator.evaluateIfApplicable(runtimeRecord(decisionFixture()), { runState: "bitnode-rush" });
  assertEqual(calls, 1, "Assembler should be called once.");
}

function testEvaluatorCalled(): void {
  let calls = 0;
  const coordinator = coordinatorFixture({
    now: [2_000, 2_001],
    assembler: () => assembly("complete"),
    evaluator: () => {
      calls++;
      return readiness("ready");
    },
  });
  const result = coordinator.evaluateIfApplicable(runtimeRecord(decisionFixture()), { runState: "bitnode-rush" });
  assertEqual(result.status, "evaluated-ready", "Expected ready.");
  assertEqual(calls, 1, "Evaluator should be called once.");
}

function testAssemblyMapping(
  assemblyStatus: StrategicRuntimeReadinessAssemblyResult["status"],
  expectedStatus: ReturnType<StrategicRuntimeReadinessCoordinator["evaluateIfApplicable"]>["status"]
): void {
  let evaluatorCalls = 0;
  const coordinator = coordinatorFixture({
    now: [2_000, 2_001],
    assembler: () => assembly(assemblyStatus),
    evaluator: () => {
      evaluatorCalls++;
      return readiness("ready");
    },
  });
  const result = coordinator.evaluateIfApplicable(runtimeRecord(decisionFixture()), { runState: "bitnode-rush" });
  assertEqual(result.status, expectedStatus, "Expected mapped assembly status.");
  assertEqual(evaluatorCalls, 0, "Evaluator must not be called for incomplete assembly.");
}

function testReadinessMapping(
  readinessStatus: ReturnType<typeof readiness>["status"],
  expectedStatus: ReturnType<StrategicRuntimeReadinessCoordinator["evaluateIfApplicable"]>["status"]
): void {
  const coordinator = coordinatorFixture({
    now: [2_000, 2_001],
    assembler: () => assembly("complete", snapshot({ conditions: [condition(readinessStatus === "waiting" ? "waiting" : readinessStatus === "blocked" ? "blocked" : "satisfied")] })),
    evaluator: (cycle, readinessSnapshot) => new StrategicExecutionReadinessEvaluator().evaluate(cycle, readinessSnapshot, { evaluatedAt: 2_000, maxDecisionAgeMs: 10_000 }),
  });
  const result = coordinator.evaluateIfApplicable(runtimeRecord(decisionFixture()), { runState: "bitnode-rush" });
  assertEqual(result.status, expectedStatus, "Expected mapped readiness status.");
}

function testReadinessStale(): void {
  const coordinator = coordinatorFixture({
    now: [20_000, 20_001],
    assembler: () => assembly("complete", snapshot({ observedAt: 20_000, decisionSelectedAt: 1_000 })),
    configuration: { maximumDecisionAgeMs: 1_000 },
  });
  const result = coordinator.evaluateIfApplicable(runtimeRecord(decisionFixture()), { runState: "bitnode-rush" });
  assertEqual(result.status, "stale", "Expected stale readiness.");
  assertEqual(result.readinessResult?.status, "stale", "Nested stale should be preserved.");
}

function testGoalMismatch(): void {
  const coordinator = coordinatorFixture({
    now: [2_000, 2_001],
    assembler: () => assembly("complete", snapshot({ strategicGoal: "build-compute-capacity" })),
  });
  const result = coordinator.evaluateIfApplicable(runtimeRecord(decisionFixture()), { runState: "bitnode-rush" });
  assertEqual(result.status, "invalid", "Expected invalid goal mismatch.");
  assertEqual(result.readinessResult?.status, "invalid", "Nested invalid should be preserved.");
}

function testObjectiveMismatch(): void {
  const coordinator = coordinatorFixture({
    now: [2_000, 2_001],
    assembler: () => assembly("complete", snapshot({ activeObjective: "increase-money-income" })),
  });
  const result = coordinator.evaluateIfApplicable(runtimeRecord(decisionFixture()), { runState: "bitnode-rush" });
  assertEqual(result.status, "invalid", "Expected invalid objective mismatch.");
}

function testNestedPreserved(): void {
  const coordinator = coordinatorFixture({
    now: [2_000, 2_001],
    assembler: () => assembly("complete", snapshot({ conditions: [condition("unknown")] })),
  });
  const result = coordinator.evaluateIfApplicable(runtimeRecord(decisionFixture()), { runState: "bitnode-rush" });
  assertEqual(result.readinessResult?.unknownConditions.length, 1, "Unknown condition must be preserved.");
}

function testHistoryRecording(): void {
  const decision = decisionFixture();
  const source = runtimeRecord(decision);
  const sourceBefore = JSON.stringify(source);
  const coordinator = coordinatorFixture({
    now: [2_000, 2_001],
    assembler: () => assembly("complete"),
  });
  const readinessRecord = coordinator.evaluateIfApplicable(source, { runState: "bitnode-rush" });
  const store = new InMemoryStrategicRuntimeHistoryStore(undefined, () => 2_500);
  const append = store.appendReadiness(readinessRecord);
  assertEqual(append.status, "appended", "Expected readiness history append.");
  assertEqual(store.snapshot().readinessEntries.length, 1, "Expected one readiness entry.");
  assertEqual(JSON.stringify(source), sourceBefore, "Source runtime record must not mutate.");
}

function testDeterminism(): void {
  const first = coordinatorFixture({ now: [2_000, 2_001], assembler: () => assembly("complete") })
    .evaluateIfApplicable(runtimeRecord(decisionFixture()), { runState: "bitnode-rush" });
  const second = coordinatorFixture({ now: [2_000, 2_001], assembler: () => assembly("complete") })
    .evaluateIfApplicable(runtimeRecord(decisionFixture()), { runState: "bitnode-rush" });
  assertEqual(JSON.stringify(first), JSON.stringify(second), "Expected deterministic record.");
}

function testFailureIsolation(): void {
  const coordinator = coordinatorFixture({
    now: [2_000, 2_001],
    assembler: () => { throw new Error("boom"); },
  });
  const result = coordinator.evaluateIfApplicable(runtimeRecord(decisionFixture()), { runState: "bitnode-rush" });
  assertEqual(result.status, "failed", "Expected failed readiness record.");
  assertEqual(result.errors.length, 1, "Expected error preserved.");
}

function coordinatorFixture(options: {
  readonly now: readonly number[];
  readonly assembler: () => StrategicRuntimeReadinessAssemblyResult;
  readonly evaluator?: (
    cycle: StrategicDecisionCycleResult<StrategicEvaluationContext>,
    snapshot: StrategicExecutionReadinessSnapshot
  ) => ReturnType<StrategicExecutionReadinessEvaluator["evaluate"]>;
  readonly configuration?: Partial<ReturnType<typeof createDefaultStrategicRuntimeReadinessConfiguration>>;
}): StrategicRuntimeReadinessCoordinator {
  let nowIndex = 0;
  const assemblerFixture = {
    assemble: options.assembler,
  } as unknown as StrategicRuntimeReadinessInputAssembler;
  const evaluatorFixture = {
    evaluate: options.evaluator ?? ((cycle: StrategicDecisionCycleResult<StrategicEvaluationContext>, readinessSnapshot: StrategicExecutionReadinessSnapshot) =>
      new StrategicExecutionReadinessEvaluator().evaluate(cycle, readinessSnapshot, { evaluatedAt: 2_000, maxDecisionAgeMs: 10_000 })),
  } as unknown as StrategicExecutionReadinessEvaluator;

  return new StrategicRuntimeReadinessCoordinator(
    assemblerFixture,
    evaluatorFixture,
    createDefaultStrategicRuntimeReadinessConfiguration(options.configuration),
    () => options.now[Math.min(nowIndex++, options.now.length - 1)] ?? 0
  );
}

function assembly(
  status: StrategicRuntimeReadinessAssemblyResult["status"],
  readinessSnapshot: StrategicExecutionReadinessSnapshot | null = status === "complete" ? snapshot() : null
): StrategicRuntimeReadinessAssemblyResult {
  return Object.freeze({
    status,
    sourceRuntimeCycleId: "runtime-cycle",
    advisoryCycleId: "decision-cycle",
    decisionCycleId: "decision-cycle",
    decisionId: "decision-1",
    opportunityId: "opportunity-1",
    domain: "infrastructure",
    strategicGoal: "complete-bitnode",
    activeObjective: "increase-compute-capacity",
    observedAt: 2_000,
    snapshot: readinessSnapshot,
    warnings: Object.freeze([]),
    errors: status === "complete" ? Object.freeze([]) : Object.freeze([{ code: `assembly-${status}`, message: status }]),
    explanation: status,
  });
}

function readiness(status: ReturnType<StrategicExecutionReadinessEvaluator["evaluate"]>["status"]) {
  return Object.freeze({
    status,
    decisionId: "decision-1",
    evaluatedAt: 2_000,
    decisionAgeMs: 1_000,
    spendableBudget: 900,
    requiredCost: 500,
    satisfiedConditions: Object.freeze([]),
    waitingConditions: status === "waiting" ? Object.freeze([condition("waiting")]) : Object.freeze([]),
    blockedConditions: status === "blocked" ? Object.freeze([condition("blocked")]) : Object.freeze([]),
    unknownConditions: Object.freeze([]),
    validationErrors: status === "invalid" ? Object.freeze([{ field: "fixture", message: "invalid" }]) : Object.freeze([]),
    warnings: Object.freeze([]),
    explanation: status,
  });
}

function snapshot(
  overrides: Partial<StrategicExecutionReadinessSnapshot> = {}
): StrategicExecutionReadinessSnapshot {
  return Object.freeze({
    observedAt: 2_000,
    decisionId: "decision-1",
    decisionSelectedAt: 1_000,
    strategicGoal: "complete-bitnode",
    activeObjective: "increase-compute-capacity",
    availableMoney: 1_000,
    financialReserve: 100,
    tacticalPhase: "bitnode-rush",
    conditions: Object.freeze([condition("satisfied")]),
    warnings: Object.freeze([]),
    ...overrides,
  });
}

function condition(status: StrategicExecutionReadinessCondition["status"]): StrategicExecutionReadinessCondition {
  return Object.freeze({
    id: `condition-${status}`,
    kind: "test",
    status,
    source: "test",
    evidence: status,
    explanation: `condition is ${status}`,
  });
}

function decisionFixture(): StrategicDecision {
  return createStrategicDecision({
    id: "decision-1",
    cycleId: "decision-cycle",
    kind: "investment",
    opportunity: opportunityFixture(),
    status: "recommended",
  });
}

function opportunityFixture(): StrategicOpportunity {
  return {
    id: "opportunity-1",
    domain: "infrastructure",
    title: "Compute",
    cost: 500,
    expectedValue: 1024,
    horizonSeconds: 3600,
    impact: { ramGain: 1024 },
    reason: "More compute.",
    objectives: ["increase-compute-capacity"],
  };
}

function runtimeRecord(
  decision: StrategicDecision,
  status: StrategicRuntimeCycleRecord["status"] = "completed"
): StrategicRuntimeCycleRecord {
  return Object.freeze({
    id: "runtime-cycle",
    attemptedAt: 900,
    completedAt: 1_000,
    durationMs: 100,
    scheduling: Object.freeze({
      status: "due",
      evaluatedAt: 900,
      due: true,
      nextEligibleAt: 900,
      waitMs: 0,
      retryDelayActive: false,
      explanation: "fixture",
      errors: Object.freeze([]),
    }),
    input: null,
    advisoryResult: status === "completed" ? Object.freeze({
      status: "readiness-not-evaluated",
      goal: "complete-bitnode",
      stoppedAt: "readiness",
      objectiveResult: null,
      decisionResult: decisionCycle(decision),
      readinessResult: null,
      warnings: Object.freeze([]),
      errors: Object.freeze([]),
      explanation: "fixture",
    }) : null,
    status,
    warnings: Object.freeze([]),
    errors: Object.freeze([]),
    explanation: "fixture",
  });
}

function decisionCycle(decision: StrategicDecision): StrategicDecisionCycleResult<StrategicEvaluationContext> {
  return {
    cycleId: "decision-cycle",
    status: "selected",
    context: {
      availableMoney: 900,
      financialReserve: 100,
      horizonSeconds: 3600,
      tacticalPhase: "old-run-state",
      strategicGoal: "complete-bitnode",
      activeObjective: "increase-compute-capacity",
    },
    evaluatorResults: [],
    executableOpportunityCount: 1,
    selectedDecision: decision,
    comparisonResult: null,
    diagnostic: "fixture",
    ambiguityReasons: [],
    errors: [],
  };
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, received ${String(actual)}.`);
  }
}
