import type { NS } from "@ns";
import { createStrategicDecision, type StrategicDecision, type StrategicEvaluationContext, type StrategicOpportunity } from "../strategy/strategic-decision";
import type { StrategicDecisionCycleResult } from "../strategy/strategic-evaluator";
import { createDefaultStrategicRuntimeConfiguration, type StrategicRuntimeCycleRecord } from "../runtime-integration/strategic-runtime-model";
import { createDefaultStrategicRuntimeReadinessConfiguration } from "../runtime-integration/strategic-runtime-readiness-model";
import { StrategicRuntimeReadinessInputAssembler } from "../runtime-integration/strategic-runtime-readiness-input-assembler";

type TestCase = Readonly<{ name: string; run: () => void }>;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "complete snapshot from fresh current observations", run: testComplete },
    { name: "exact source age boundary is accepted", run: testExactBoundary },
    { name: "stale source record is explicit", run: testStale },
    { name: "negative money is invalid", run: testNegativeMoney },
    { name: "negative reserve is invalid", run: testNegativeReserve },
    { name: "decision identity mismatch is invalid", run: testDecisionMismatch },
    { name: "unknown RunState produces partial snapshot", run: testUnknownRunState },
    { name: "money read failure is failed-safe invalid", run: testMoneyReadFailure },
  ];
  let failures = 0;

  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] strategic-runtime-readiness-input-assembler: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] strategic-runtime-readiness-input-assembler: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} strategic runtime readiness input assembler test(s) failed.`);
  }

  ns.tprint(`[TEST] strategic-runtime-readiness-input-assembler: ${tests.length}/${tests.length} PASS.`);
}

function testComplete(): void {
  const decision = decisionFixture();
  const result = assembler(1_000).assemble({
    record: runtimeRecord(decision),
    decision,
    observedAt: 1_500,
    runState: "bitnode-rush",
  });
  assertEqual(result.status, "complete", "Expected complete assembly.");
  assertEqual(result.snapshot?.availableMoney, 1_000, "Expected current money.");
  assertEqual(result.snapshot?.financialReserve, 100, "Expected configured reserve.");
  assertEqual(result.snapshot?.tacticalPhase, "bitnode-rush", "Expected fresh RunState.");
}

function testExactBoundary(): void {
  const decision = decisionFixture();
  const result = assembler(1_000, { maximumSourceObservationAgeMs: 500 }).assemble({
    record: runtimeRecord(decision),
    decision,
    observedAt: 1_500,
    runState: "bitnode-rush",
  });
  assertEqual(result.status, "complete", "Exact freshness boundary should be accepted.");
}

function testStale(): void {
  const decision = decisionFixture();
  const result = assembler(1_000, { maximumSourceObservationAgeMs: 499 }).assemble({
    record: runtimeRecord(decision),
    decision,
    observedAt: 1_500,
    runState: "bitnode-rush",
  });
  assertEqual(result.status, "stale", "Expected stale assembly.");
}

function testNegativeMoney(): void {
  const decision = decisionFixture();
  const result = assembler(-1).assemble({
    record: runtimeRecord(decision),
    decision,
    observedAt: 1_500,
    runState: "bitnode-rush",
  });
  assertEqual(result.status, "invalid", "Expected invalid money.");
  assert(result.errors.some((error) => error.code === "invalid-readiness-money"), "Expected money error.");
}

function testNegativeReserve(): void {
  const decision = decisionFixture();
  const result = assembler(1_000, {}, -1).assemble({
    record: runtimeRecord(decision),
    decision,
    observedAt: 1_500,
    runState: "bitnode-rush",
  });
  assertEqual(result.status, "invalid", "Expected invalid reserve.");
}

function testDecisionMismatch(): void {
  const decision = decisionFixture();
  const otherDecision = createStrategicDecision({
    id: "other-decision",
    cycleId: "decision-cycle",
    kind: "investment",
    opportunity: opportunityFixture(),
    status: "recommended",
  });
  const result = assembler(1_000).assemble({
    record: runtimeRecord(decision),
    decision: otherDecision,
    observedAt: 1_500,
    runState: "bitnode-rush",
  });
  assertEqual(result.status, "invalid", "Expected invalid mismatch.");
  assert(result.errors.some((error) => error.code === "readiness-decision-mismatch"), "Expected decision mismatch.");
}

function testUnknownRunState(): void {
  const decision = decisionFixture();
  const result = assembler(1_000).assemble({
    record: runtimeRecord(decision),
    decision,
    observedAt: 1_500,
    runState: null,
  });
  assertEqual(result.status, "partial", "Unknown run state should remain partial.");
  assertEqual(result.snapshot?.conditions.some((condition) => condition.status === "unknown"), true, "Expected unknown condition.");
}

function testMoneyReadFailure(): void {
  const decision = decisionFixture();
  const result = new StrategicRuntimeReadinessInputAssembler(
    { getServerMoneyAvailable: () => { throw new Error("money unavailable"); } },
    createDefaultStrategicRuntimeConfiguration(),
    createDefaultStrategicRuntimeReadinessConfiguration()
  ).assemble({
    record: runtimeRecord(decision),
    decision,
    observedAt: 1_500,
    runState: "bitnode-rush",
  });
  assertEqual(result.status, "invalid", "Expected invalid when money read fails.");
  assert(result.errors.some((error) => error.code === "readiness-money-unavailable"), "Expected money read error.");
}

function assembler(
  money: number,
  readinessOverrides: Partial<ReturnType<typeof createDefaultStrategicRuntimeReadinessConfiguration>> = {},
  reserve = 100
): StrategicRuntimeReadinessInputAssembler {
  return new StrategicRuntimeReadinessInputAssembler(
    { getServerMoneyAvailable: () => money },
    createDefaultStrategicRuntimeConfiguration({ financialReserve: reserve }),
    createDefaultStrategicRuntimeReadinessConfiguration(readinessOverrides)
  );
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

function runtimeRecord(decision: StrategicDecision): StrategicRuntimeCycleRecord {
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
    advisoryResult: Object.freeze({
      status: "readiness-not-evaluated",
      goal: "complete-bitnode",
      stoppedAt: "readiness",
      objectiveResult: null,
      decisionResult: decisionCycle(decision),
      readinessResult: null,
      warnings: Object.freeze([]),
      errors: Object.freeze([]),
      explanation: "fixture",
    }),
    status: "completed",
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

function assert(value: boolean, message: string): void {
  if (!value) throw new Error(message);
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, received ${String(actual)}.`);
  }
}
