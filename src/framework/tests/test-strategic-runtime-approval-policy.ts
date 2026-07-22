import type { NS } from "@ns";
import { getPurchasedServerPlanFingerprint } from "../infrastructure/purchased-server-plan-fingerprint";
import type { InfrastructureStrategicOpportunity } from "../infrastructure/infrastructure-strategic-opportunity-evaluator";
import type { PurchasedServerPlan, PurchasedServerPlanStep } from "../infrastructure/purchased-server-planner";
import { createStrategicDecision, type StrategicDecision, type StrategicEvaluationContext, type StrategicOpportunity } from "../strategy/strategic-decision";
import type { StrategicDecisionCycleResult } from "../strategy/strategic-evaluator";
import type { StrategicAdvisoryCycleResult } from "../strategy/strategic-advisory-cycle";
import type { StrategicExecutionReadinessSnapshot, StrategicExecutionReadinessResult } from "../strategy/strategic-execution-readiness";
import { InMemoryStrategicRuntimeHistoryStore } from "../runtime-integration/strategic-runtime-history-store";
import type { StrategicRuntimeCycleRecord } from "../runtime-integration/strategic-runtime-model";
import type { StrategicRuntimeReadinessRecord } from "../runtime-integration/strategic-runtime-readiness-model";
import { createDefaultStrategicRuntimeApprovalPolicy } from "../runtime-integration/strategic-runtime-approval-model";
import type { StrategicRuntimeApprovalDecision } from "../runtime-integration/strategic-runtime-approval-model";
import { StrategicRuntimeApprovalPolicyEvaluator } from "../runtime-integration/strategic-runtime-approval-policy";
import type { StrategicRuntimeExecutionRecord } from "../runtime-integration/strategic-runtime-execution-model";

type TestCase = Readonly<{ name: string; run: () => void }>;

const NOW = 2_000;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "readiness not ready produces no approval", run: testReadinessNotReady },
    { name: "ready calls policy and approves dry-run", run: testReadyApproves },
    { name: "policy disabled", run: testPolicyDisabled },
    { name: "unsupported domain", run: testUnsupportedDomain },
    { name: "unsupported kind", run: testUnsupportedKind },
    { name: "absolute cost exact", run: testAbsoluteCostExact },
    { name: "absolute cost exceeded", run: testAbsoluteCostExceeded },
    { name: "ratio exact", run: testRatioExact },
    { name: "ratio exceeded", run: testRatioExceeded },
    { name: "reserve preserved", run: testReservePreserved },
    { name: "reserve mismatch invalid", run: testReserveMismatch },
    { name: "minimum impact met", run: testMinimumImpactMet },
    { name: "minimum impact missing", run: testMinimumImpactMissing },
    { name: "cooldown active", run: testCooldownActive },
    { name: "cooldown expired", run: testCooldownExpired },
    { name: "maximum attempts reached", run: testMaximumAttemptsReached },
    { name: "dry-run default", run: testDryRunDefault },
    { name: "live disabled", run: testLiveDisabled },
    { name: "live explicitly enabled", run: testLiveEnabled },
    { name: "deterministic approval", run: testDeterminism },
  ];
  let failures = 0;

  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] strategic-runtime-approval-policy: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] strategic-runtime-approval-policy: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} strategic runtime approval policy test(s) failed.`);
  }

  ns.tprint(`[TEST] strategic-runtime-approval-policy: ${tests.length}/${tests.length} PASS.`);
}

function testReadinessNotReady(): void {
  const result = evaluate({ readiness: readinessRecord({ status: "evaluated-not-ready", readinessResult: readinessResult("waiting") }) });
  assertEqual(result.status, "not-applicable", "Expected not-applicable.");
  assertEqual(result.approval, null, "No approval should be created.");
}

function testReadyApproves(): void {
  const result = evaluate();
  assertEqual(result.status, "approved", "Expected approved.");
  assertEqual(result.approval?.status, "approved", "Expected explicit approval.");
}

function testPolicyDisabled(): void {
  assertEqual(evaluate({ policy: { enabled: false } }).status, "disabled", "Expected disabled.");
}

function testUnsupportedDomain(): void {
  const decision = decisionFixture(genericOpportunity({ domain: "augmentations" }));
  const result = evaluate({ runtime: runtimeRecord(decision), readiness: readinessRecord({ selectedDecision: decision, domain: "augmentations" }) });
  assertEqual(result.status, "not-applicable", "Expected not-applicable domain.");
}

function testUnsupportedKind(): void {
  const result = evaluate({ opportunity: opportunityFixture(planFixture(), { scope: "other" as "purchased-servers" }) });
  assertEqual(result.status, "rejected", "Expected unsupported kind rejection.");
}

function testAbsoluteCostExact(): void {
  assertEqual(evaluate({ policy: { maximumAbsoluteCost: 500 } }).status, "approved", "Expected exact cost approval.");
}

function testAbsoluteCostExceeded(): void {
  assertEqual(evaluate({ policy: { maximumAbsoluteCost: 499 } }).status, "rejected", "Expected cost rejection.");
}

function testRatioExact(): void {
  assertEqual(evaluate({ policy: { maximumSpendableBudgetRatio: 0.5 } }).status, "approved", "Expected exact ratio approval.");
}

function testRatioExceeded(): void {
  assertEqual(evaluate({ policy: { maximumSpendableBudgetRatio: 0.49 } }).status, "rejected", "Expected ratio rejection.");
}

function testReservePreserved(): void {
  assertEqual(evaluate({ policy: { minimumRemainingReserve: 100 } }).status, "approved", "Expected reserve approval.");
}

function testReserveMismatch(): void {
  const result = evaluate({ opportunity: opportunityFixture(planFixture(), { reserveRequired: 101 }) });
  assertEqual(result.status, "invalid", "Expected invalid reserve mismatch.");
}

function testMinimumImpactMet(): void {
  assertEqual(evaluate({ policy: { minimumNetRamGain: 8 } }).status, "approved", "Expected RAM gain approval.");
}

function testMinimumImpactMissing(): void {
  assertEqual(evaluate({ policy: { minimumNetRamGain: 9 } }).status, "rejected", "Expected RAM gain rejection.");
}

function testCooldownActive(): void {
  const history = historyWithExecution(1_800, "completed");
  const result = evaluate({
    history,
    requestLiveExecution: true,
    policy: { dryRunOnly: false, liveExecutionEnabled: true, executionCooldownMs: 1_000, maximumAttemptsPerDecision: 2 },
  });
  assertEqual(result.status, "rejected", "Expected cooldown rejection.");
}

function testCooldownExpired(): void {
  const history = historyWithExecution(500, "completed");
  const result = evaluate({
    history,
    requestLiveExecution: true,
    policy: { dryRunOnly: false, liveExecutionEnabled: true, executionCooldownMs: 1_000, maximumAttemptsPerDecision: 2 },
  });
  assertEqual(result.status, "approved", "Expected cooldown elapsed approval.");
}

function testMaximumAttemptsReached(): void {
  const history = historyWithExecution(500, "failed");
  const result = evaluate({
    history,
    requestLiveExecution: true,
    policy: { dryRunOnly: false, liveExecutionEnabled: true, maximumAttemptsPerDecision: 1 },
  });
  assertEqual(result.status, "rejected", "Expected maximum attempt rejection.");
}

function testDryRunDefault(): void {
  const result = evaluate();
  assertEqual(result.status, "approved", "Expected approval.");
  assertEqual(result.dryRun, true, "Expected dry-run default.");
}

function testLiveDisabled(): void {
  assertEqual(evaluate({ requestLiveExecution: true }).status, "rejected", "Expected live rejection.");
}

function testLiveEnabled(): void {
  const result = evaluate({
    requestLiveExecution: true,
    policy: { dryRunOnly: false, liveExecutionEnabled: true },
  });
  assertEqual(result.status, "approved", "Expected live approval.");
  assertEqual(result.dryRun, false, "Expected live mode.");
}

function testDeterminism(): void {
  const first = evaluate();
  const second = evaluate();
  assertEqual(JSON.stringify(first), JSON.stringify(second), "Expected deterministic result.");
}

function evaluate(options: {
  readonly opportunity?: InfrastructureStrategicOpportunity;
  readonly runtime?: StrategicRuntimeCycleRecord;
  readonly readiness?: StrategicRuntimeReadinessRecord;
  readonly policy?: Partial<ReturnType<typeof createDefaultStrategicRuntimeApprovalPolicy>>;
  readonly history?: ReturnType<InMemoryStrategicRuntimeHistoryStore["snapshot"]>;
  readonly requestLiveExecution?: boolean;
} = {}) {
  const opportunity = options.opportunity ?? opportunityFixture();
  const decision = decisionFixture(opportunity);
  const runtime = options.runtime ?? runtimeRecord(decision);
  const readiness = options.readiness ?? readinessRecord({ selectedDecision: decision });

  return new StrategicRuntimeApprovalPolicyEvaluator().evaluate({
    runtimeRecord: runtime,
    readinessRecord: readiness,
    policy: createDefaultStrategicRuntimeApprovalPolicy(options.policy),
    history: options.history ?? null,
    evaluatedAt: NOW,
    requestLiveExecution: options.requestLiveExecution,
  });
}

function historyWithExecution(completedAt: number, status: StrategicRuntimeExecutionRecord["status"]) {
  const store = new InMemoryStrategicRuntimeHistoryStore(undefined, () => completedAt);
  store.appendExecution({
    id: `execution-${completedAt}-${status}`,
    sourceRuntimeCycleId: "runtime-cycle",
    readinessRecordId: "readiness-record",
    advisoryCycleId: "decision-cycle",
    decisionCycleId: "decision-cycle",
    decisionId: "decision-1",
    opportunityId: "infrastructure:purchased-servers",
    domain: "infrastructure",
    attemptedAt: completedAt - 10,
    completedAt,
    durationMs: 10,
    approvalDecision: approvalDecisionFixture(),
    gatewayResult: null,
    executionAttempt: {
      id: "attempt",
      sourceRuntimeCycleId: "runtime-cycle",
      readinessRecordId: "readiness-record",
      approvalDecisionId: "approval",
      handoffId: "handoff",
      domain: "infrastructure",
      dryRun: false,
      executionOptions: { dryRun: false, hostnamePrefix: "pserv", abortOnFirstFailure: true, reserve: 100 },
      attemptedAt: completedAt - 10,
      explanation: "fixture",
    },
    executionResult: null,
    status,
    warnings: [],
    errors: [],
    explanation: "fixture",
  });
  return store.snapshot();
}

function runtimeRecord(decision: StrategicDecision): StrategicRuntimeCycleRecord {
  return {
    id: "runtime-cycle",
    attemptedAt: 1_000,
    completedAt: 1_100,
    durationMs: 100,
    scheduling: {
      status: "due",
      evaluatedAt: 1_000,
      due: true,
      nextEligibleAt: 1_000,
      waitMs: 0,
      retryDelayActive: false,
      explanation: "fixture",
      errors: [],
    },
    input: null,
    advisoryResult: advisoryResult(decision),
    status: "completed",
    warnings: [],
    errors: [],
    explanation: "fixture",
  };
}

function readinessRecord(overrides: Partial<StrategicRuntimeReadinessRecord> = {}): StrategicRuntimeReadinessRecord {
  const decision = overrides.selectedDecision ?? decisionFixture();
  const snapshotValue = snapshot(decision);

  return {
    id: "readiness-record",
    sourceRuntimeCycleId: "runtime-cycle",
    advisoryCycleId: "decision-cycle",
    decisionCycleId: "decision-cycle",
    decisionId: decision.id,
    opportunityId: decision.opportunityId,
    domain: decision.domain,
    status: "evaluated-ready",
    attemptedAt: 1_900,
    completedAt: 1_900,
    durationMs: 0,
    selectedDecision: decision,
    assemblyResult: {
      status: "complete",
      sourceRuntimeCycleId: "runtime-cycle",
      advisoryCycleId: "decision-cycle",
      decisionCycleId: "decision-cycle",
      decisionId: decision.id,
      opportunityId: decision.opportunityId,
      domain: decision.domain,
      strategicGoal: "complete-bitnode",
      activeObjective: "increase-compute-capacity",
      observedAt: 1_900,
      snapshot: snapshotValue,
      warnings: [],
      errors: [],
      explanation: "fixture",
    },
    readinessResult: readinessResult("ready"),
    warnings: [],
    errors: [],
    explanation: "fixture",
    ...overrides,
  };
}

function readinessResult(status: StrategicExecutionReadinessResult["status"]): StrategicExecutionReadinessResult {
  return {
    status,
    decisionId: "decision-1",
    evaluatedAt: 1_900,
    decisionAgeMs: 800,
    spendableBudget: 1_000,
    requiredCost: 500,
    satisfiedConditions: [],
    waitingConditions: status === "waiting" ? [{ id: "wait", kind: "fixture", status: "waiting", source: "test", explanation: "wait" }] : [],
    blockedConditions: [],
    unknownConditions: [],
    validationErrors: [],
    warnings: [],
    explanation: "fixture",
  };
}

function snapshot(decision: StrategicDecision): StrategicExecutionReadinessSnapshot {
  return {
    observedAt: 1_900,
    decisionId: decision.id,
    decisionSelectedAt: 1_100,
    strategicGoal: "complete-bitnode",
    activeObjective: "increase-compute-capacity",
    availableMoney: 1_100,
    financialReserve: 100,
    tacticalPhase: "bitnode-rush",
    conditions: [{ id: "explicit", kind: "fixture", status: "satisfied", source: "test", explanation: "ok" }],
    warnings: [],
  };
}

function advisoryResult(decision: StrategicDecision): StrategicAdvisoryCycleResult<StrategicEvaluationContext> {
  return {
    status: "readiness-not-evaluated",
    goal: "complete-bitnode",
    stoppedAt: "readiness",
    objectiveResult: null,
    decisionResult: decisionCycle(decision),
    readinessResult: null,
    warnings: [],
    errors: [],
    explanation: "fixture",
  };
}

function decisionCycle(decision: StrategicDecision): StrategicDecisionCycleResult<StrategicEvaluationContext> {
  return {
    cycleId: "decision-cycle",
    status: "selected",
    context: { availableMoney: 1_100, financialReserve: 100, horizonSeconds: 3600, strategicGoal: "complete-bitnode", activeObjective: "increase-compute-capacity" },
    evaluatorResults: [],
    executableOpportunityCount: 1,
    selectedDecision: decision,
    comparisonResult: null,
    diagnostic: "fixture",
    ambiguityReasons: [],
    errors: [],
  };
}

function decisionFixture(opportunity: StrategicOpportunity = opportunityFixture()): StrategicDecision {
  return createStrategicDecision({
    id: "decision-1",
    cycleId: "decision-cycle",
    kind: "investment",
    opportunity,
    status: "recommended",
  });
}

function opportunityFixture(plan: PurchasedServerPlan = planFixture(), overrides: Partial<InfrastructureStrategicOpportunity> = {}): InfrastructureStrategicOpportunity {
  return {
    id: "infrastructure:purchased-servers",
    domain: "infrastructure",
    title: "Invest in purchased server capacity",
    cost: plan.totalCost,
    expectedValue: plan.netRamGain,
    horizonSeconds: 3600,
    impact: { ramGain: plan.netRamGain },
    reason: "More RAM.",
    strategicClass: "investment",
    objectives: ["increase-compute-capacity"],
    availableMoney: 1_100,
    reserveRequired: 100,
    spendableBudget: 1_000,
    planCost: plan.totalCost,
    affordable: true,
    currentPurchasedRam: 0,
    projectedPurchasedRam: plan.netRamGain,
    currentTotalRootedRam: 1024,
    projectedTotalRootedRam: 1024 + plan.netRamGain,
    netRamGain: plan.netRamGain,
    relativeCapacityIncrease: plan.netRamGain / 1024,
    ramEfficiency: plan.efficiency,
    scope: "purchased-servers",
    planFingerprint: getPurchasedServerPlanFingerprint(plan),
    ...overrides,
    plan: overrides.plan ?? plan,
  };
}

function genericOpportunity(overrides: Partial<StrategicOpportunity>): StrategicOpportunity {
  return {
    id: "generic-opportunity",
    domain: "augmentations",
    title: "Generic",
    cost: 500,
    expectedValue: 8,
    horizonSeconds: 3600,
    impact: { ramGain: 8 },
    reason: "fixture",
    objectives: ["increase-compute-capacity"],
    ...overrides,
  };
}

function planFixture(): PurchasedServerPlan {
  const steps = [buy(8)];
  return {
    budget: 1_000,
    spendableBudget: 1_000,
    reserve: 0,
    totalCost: 500,
    currentPurchasedRam: 0,
    projectedPurchasedRam: 8,
    netRamGain: 8,
    totalRamGain: 8,
    efficiency: 8 / 500,
    remainingBudget: 500,
    slotsUsedBefore: 0,
    slotsUsedAfter: 1,
    steps,
    reason: "fixture",
  };
}

function buy(targetRam: number): PurchasedServerPlanStep {
  return { type: "buy", host: null, targetRam, cost: 500, ramGain: targetRam, reason: "fixture" };
}

function approvalDecisionFixture(): StrategicRuntimeApprovalDecision {
  return {
    id: "approval-decision",
    status: "approved",
    policyId: "policy",
    policyVersion: "1",
    sourceRuntimeCycleId: "runtime-cycle",
    readinessRecordId: "readiness-record",
    advisoryCycleId: "decision-cycle",
    decisionCycleId: "decision-cycle",
    decisionId: "decision-1",
    opportunityId: "infrastructure:purchased-servers",
    domain: "infrastructure",
    opportunityKind: "purchased-servers",
    dryRun: false,
    evaluatedAt: 1_000,
    approval: null,
    safeguards: [],
    reasons: [],
    warnings: [],
    errors: [],
    explanation: "fixture",
  };
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
  }
}
