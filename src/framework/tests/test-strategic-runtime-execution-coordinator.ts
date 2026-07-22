import type { NS } from "@ns";
import { InfrastructureStrategicExecutionAdapter } from "../infrastructure/infrastructure-strategic-execution-adapter";
import type { PurchasedServerExecutor } from "../infrastructure/infrastructure-strategic-execution-adapter";
import type { InfrastructureStrategicOpportunity } from "../infrastructure/infrastructure-strategic-opportunity-evaluator";
import { getPurchasedServerPlanFingerprint } from "../infrastructure/purchased-server-plan-fingerprint";
import type { PurchasedServerExecutionResult } from "../infrastructure/purchased-server-executor";
import type { PurchasedServerPlan, PurchasedServerPlanStep } from "../infrastructure/purchased-server-planner";
import { createStrategicDecision, type StrategicDecision, type StrategicEvaluationContext } from "../strategy/strategic-decision";
import type { StrategicDecisionCycleResult } from "../strategy/strategic-evaluator";
import type { StrategicAdvisoryCycleResult } from "../strategy/strategic-advisory-cycle";
import { StrategicExecutionGateway } from "../strategy/strategic-execution-gateway";
import type { StrategicExecutionReadinessSnapshot, StrategicExecutionReadinessResult } from "../strategy/strategic-execution-readiness";
import { InMemoryStrategicRuntimeHistoryStore } from "../runtime-integration/strategic-runtime-history-store";
import type { StrategicRuntimeCycleRecord } from "../runtime-integration/strategic-runtime-model";
import type { StrategicRuntimeReadinessRecord } from "../runtime-integration/strategic-runtime-readiness-model";
import { createDefaultStrategicRuntimeApprovalPolicy } from "../runtime-integration/strategic-runtime-approval-model";
import { StrategicRuntimeApprovalPolicyEvaluator } from "../runtime-integration/strategic-runtime-approval-policy";
import { StrategicRuntimeExecutionCoordinator } from "../runtime-integration/strategic-runtime-execution-coordinator";

type TestCase = Readonly<{ name: string; run: () => void }>;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "readiness not ready creates no approval", run: testReadinessNotReady },
    { name: "dry-run default reaches adapter", run: testDryRunDefault },
    { name: "live disabled is rejected", run: testLiveDisabled },
    { name: "live enabled passes dryRun=false", run: testLiveEnabled },
    { name: "executor completed maps runtime completed", run: () => testExecutorStatus("completed", "completed") },
    { name: "executor partial maps runtime partially-completed", run: () => testExecutorStatus("partially-completed", "partially-completed") },
    { name: "executor failure maps runtime failed", run: () => testExecutorStatus("failed", "failed") },
    { name: "adapter validation failure maps invalid", run: testAdapterInvalid },
    { name: "gateway rejection maps handoff-rejected", run: testGatewayRejected },
    { name: "history records execution", run: testHistoryRecording },
    { name: "maximum attempt blocks second live execution", run: testMaximumAttemptBlocksSecondLive },
    { name: "executor exception is isolated", run: testExecutorExceptionIsolation },
    { name: "deterministic dry-run record", run: testDeterminism },
  ];
  let failures = 0;

  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] strategic-runtime-execution-coordinator: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] strategic-runtime-execution-coordinator: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} strategic runtime execution coordinator test(s) failed.`);
  }

  ns.tprint(`[TEST] strategic-runtime-execution-coordinator: ${tests.length}/${tests.length} PASS.`);
}

function testReadinessNotReady(): void {
  const execution = execute({ readiness: readinessRecord({ status: "evaluated-not-ready", readinessResult: readinessResult("waiting") }) });
  assertEqual(execution.record.status, "not-approved", "Expected not-approved.");
  assertEqual(execution.calls.length, 0, "Executor must not run.");
}

function testDryRunDefault(): void {
  const execution = execute();
  assertEqual(execution.record.status, "dry-run", "Expected dry-run.");
  assertEqual(execution.calls.length, 1, "Executor should run once in dry-run.");
  assertEqual(execution.calls[0]?.options.dryRun, true, "Expected dry-run options.");
}

function testLiveDisabled(): void {
  const execution = execute({ requestLiveExecution: true });
  assertEqual(execution.record.status, "not-approved", "Expected rejected live request.");
  assertEqual(execution.calls.length, 0, "Executor must not run.");
}

function testLiveEnabled(): void {
  const execution = execute({
    requestLiveExecution: true,
    policy: { dryRunOnly: false, liveExecutionEnabled: true },
  });
  assertEqual(execution.record.status, "completed", "Expected completed live fixture.");
  assertEqual(execution.calls[0]?.options.dryRun, false, "Expected live options.");
}

function testExecutorStatus(
  executorStatus: PurchasedServerExecutionResult["status"],
  expectedStatus: ReturnType<typeof execute>["record"]["status"]
): void {
  const execution = execute({
    requestLiveExecution: executorStatus !== "dry-run",
    policy: { dryRunOnly: executorStatus === "dry-run", liveExecutionEnabled: executorStatus !== "dry-run" },
    domainResult: purchasedServerResult(executorStatus),
  });
  assertEqual(execution.record.status, expectedStatus, "Expected mapped status.");
}

function testAdapterInvalid(): void {
  const plan = planFixture({ totalCost: 501 });
  const opportunity = opportunityFixture(planFixture(), { plan });
  const decision = decisionFixture(opportunity);
  const execution = execute({
    runtime: runtimeRecord(decision),
    readiness: readinessRecord({ selectedDecision: decision }),
    opportunity,
  });
  assertEqual(execution.record.status, "invalid", "Expected adapter invalid.");
  assertEqual(execution.calls.length, 0, "Executor must not run after adapter validation failure.");
}

function testGatewayRejected(): void {
  const execution = execute({
    gateway: {
      createHandoff: () => ({
        status: "not-approved",
        advisoryCycleId: "decision-cycle",
        handoff: null,
        validationErrors: [],
        staleReasons: [],
        readinessReasons: [],
        approvalReasons: [{ field: "approval", message: "synthetic gateway rejection" }],
        errors: [],
        explanation: "synthetic gateway rejection",
      }),
    } as unknown as StrategicExecutionGateway,
  });
  assertEqual(execution.record.status, "handoff-rejected", "Expected gateway rejection.");
}

function testHistoryRecording(): void {
  const history = new InMemoryStrategicRuntimeHistoryStore(undefined, () => 2_500);
  const execution = execute({ history });
  assertEqual(execution.record.status, "dry-run", "Expected dry-run.");
  assertEqual(history.snapshot().executionEntries.length, 1, "Expected one execution history entry.");
}

function testMaximumAttemptBlocksSecondLive(): void {
  const history = new InMemoryStrategicRuntimeHistoryStore(undefined, () => 2_500);
  const first = execute({
    history,
    requestLiveExecution: true,
    policy: { dryRunOnly: false, liveExecutionEnabled: true, maximumAttemptsPerDecision: 1 },
  });
  const second = execute({
    history,
    requestLiveExecution: true,
    policy: { dryRunOnly: false, liveExecutionEnabled: true, maximumAttemptsPerDecision: 1, executionCooldownMs: 0 },
  });
  assertEqual(first.record.status, "completed", "Expected first live completed.");
  assertEqual(second.record.status, "not-approved", "Expected second live rejected.");
  assertEqual(second.calls.length, 0, "Executor must not run twice.");
}

function testExecutorExceptionIsolation(): void {
  const execution = execute({ executorThrows: true });
  assertEqual(execution.record.status, "failed", "Expected failed record.");
}

function testDeterminism(): void {
  const first = execute().record;
  const second = execute().record;
  assertEqual(JSON.stringify(first), JSON.stringify(second), "Expected deterministic records.");
}

function execute(options: {
  readonly runtime?: StrategicRuntimeCycleRecord;
  readonly readiness?: StrategicRuntimeReadinessRecord;
  readonly policy?: Partial<ReturnType<typeof createDefaultStrategicRuntimeApprovalPolicy>>;
  readonly history?: InMemoryStrategicRuntimeHistoryStore;
  readonly requestLiveExecution?: boolean;
  readonly domainResult?: PurchasedServerExecutionResult;
  readonly executorThrows?: boolean;
  readonly opportunity?: InfrastructureStrategicOpportunity;
  readonly planOverride?: PurchasedServerPlan;
  readonly gateway?: StrategicExecutionGateway;
} = {}) {
  const calls: { plan: PurchasedServerPlan; options: { dryRun: boolean } }[] = [];
  const history = options.history ?? new InMemoryStrategicRuntimeHistoryStore(undefined, () => 2_500);
  const executor: PurchasedServerExecutor = (plan, executionOptions) => {
    calls.push({ plan, options: executionOptions });
    if (options.executorThrows) throw new Error("synthetic executor failure");
    return options.domainResult ?? purchasedServerResult(executionOptions.dryRun ? "dry-run" : "completed");
  };
  const opportunity = options.opportunity ?? opportunityFixture(options.planOverride ?? planFixture());
  const decision = decisionFixture(opportunity);
  const runtime = options.runtime ?? runtimeRecord(decision);
  const readiness = options.readiness ?? readinessRecord({ selectedDecision: decision });
  const coordinator = new StrategicRuntimeExecutionCoordinator(
    createDefaultStrategicRuntimeApprovalPolicy(options.policy),
    new StrategicRuntimeApprovalPolicyEvaluator(),
    options.gateway ?? new StrategicExecutionGateway(),
    new InfrastructureStrategicExecutionAdapter(),
    executor,
    history,
    nowSequence([2_000, 2_001, 2_002])
  );

  const record = coordinator.executeIfApproved(runtime, readiness, {
    requestLiveExecution: options.requestLiveExecution ?? false,
    hostnamePrefix: "pserv",
    abortOnFirstFailure: true,
  });

  return { record, calls };
}

function nowSequence(values: readonly number[]): () => number {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)] ?? values[values.length - 1] ?? 0;
}

function runtimeRecord(decision: StrategicDecision): StrategicRuntimeCycleRecord {
  return {
    id: "runtime-cycle",
    attemptedAt: 1_000,
    completedAt: 1_100,
    durationMs: 100,
    scheduling: { status: "due", evaluatedAt: 1_000, due: true, nextEligibleAt: 1_000, waitMs: 0, retryDelayActive: false, explanation: "fixture", errors: [] },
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

function readinessResult(
  status: StrategicExecutionReadinessResult["status"],
  snapshotOverrides: Partial<StrategicExecutionReadinessSnapshot> = {}
): StrategicExecutionReadinessResult {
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
    warnings: snapshotOverrides.activeObjective ? ["fixture objective mismatch"] : [],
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
    objectiveResult: {
      cycleId: "objective-cycle",
      status: "selected",
      goal: "complete-bitnode",
      sourceId: "fixture",
      snapshotMetadata: {},
      candidates: [],
      sourceWarnings: [],
      sourceDiagnostics: [],
      unavailableFacts: [],
      sourceExplanation: "fixture",
      resolution: {
        status: "selected",
        goal: "complete-bitnode",
        candidates: [],
        eligibleCandidates: [],
        remainingCandidates: [],
        excludedCandidates: [],
        selectedObjective: "increase-compute-capacity",
        selectedCandidate: null,
        candidateSnapshots: [],
        appliedCriteria: [],
        skippedCriteria: [],
        ambiguityReason: null,
        diagnostic: "fixture",
        errors: [],
      },
      resolvedContext: { availableMoney: 1_100, financialReserve: 100, horizonSeconds: 3600, strategicGoal: "complete-bitnode", activeObjective: "increase-compute-capacity" },
      errors: [],
      explanation: "fixture",
    },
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

function decisionFixture(opportunity: InfrastructureStrategicOpportunity = opportunityFixture()): StrategicDecision {
  return createStrategicDecision({ id: "decision-1", cycleId: "decision-cycle", kind: "investment", opportunity, status: "recommended" });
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

function planFixture(overrides: Partial<PurchasedServerPlan> = {}): PurchasedServerPlan {
  const steps = overrides.steps ?? [buy(8)];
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
    ...overrides,
  };
}

function buy(targetRam: number): PurchasedServerPlanStep {
  return { type: "buy", host: null, targetRam, cost: 500, ramGain: targetRam, reason: "fixture" };
}

function purchasedServerResult(status: PurchasedServerExecutionResult["status"]): PurchasedServerExecutionResult {
  return {
    status,
    actionsRequested: 1,
    actionsSucceeded: status === "completed" || status === "partially-completed" ? 1 : 0,
    actionsFailed: status === "failed" || status === "partially-completed" ? 1 : 0,
    actionsSkipped: status === "dry-run" ? 1 : 0,
    amountSpent: status === "completed" || status === "partially-completed" ? 500 : 0,
    ramGained: status === "completed" || status === "partially-completed" ? 8 : 0,
    createdServers: status === "completed" || status === "partially-completed" ? ["pserv-01"] : [],
    replacedServers: [],
    errors: status === "failed" ? ["executor failure"] : [],
    actionResults: [],
  };
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
  }
}
