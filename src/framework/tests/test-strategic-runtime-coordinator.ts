import type { NS } from "@ns";
import type { BitNodeProgressionSnapshot } from "../progression/bitnode-progression-snapshot";
import { InMemoryStrategicRuntimeDiagnosticsSink } from "../runtime-integration/strategic-runtime-diagnostics";
import type { StrategicRuntimeInputAssembler } from "../runtime-integration/strategic-runtime-input-assembler";
import {
  createDefaultStrategicRuntimeConfiguration,
  createDefaultStrategicRuntimeSchedule,
  type StrategicRuntimeInputBundle,
} from "../runtime-integration/strategic-runtime-model";
import { StrategicRuntimeCoordinator } from "../runtime-integration/strategic-runtime-coordinator";
import { StrategicRuntimeScheduler } from "../runtime-integration/strategic-runtime-scheduler";
import type {
  StrategicEvaluationContext,
  StrategicOpportunity,
} from "../strategy/strategic-decision";
import type {
  StrategicEvaluationResult,
  StrategicOpportunityEvaluator,
} from "../strategy/strategic-evaluator";

type TestCase = Readonly<{ name: string; run: () => Promise<void> | void }>;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "not due skips assembler and advisory cycle", run: testNotDue },
    { name: "input unavailable does not invoke advisory cycle", run: testInputUnavailable },
    { name: "selected decision remains readiness-not-evaluated", run: testSelectedDecisionNoReadiness },
    { name: "ambiguous opportunities map to runtime ambiguous", run: testAmbiguous },
    { name: "evaluator failure is isolated", run: testEvaluatorFailure },
    { name: "failure state enables retry delay", run: testRetryState },
    { name: "deterministic records for identical inputs", run: testDeterminism },
  ];
  let failures = 0;

  for (const test of tests) {
    try {
      await test.run();
      ns.tprint(`[TEST][PASS] strategic-runtime-coordinator: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] strategic-runtime-coordinator: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} strategic runtime coordinator test(s) failed.`);
  }

  ns.tprint(`[TEST] strategic-runtime-coordinator: ${tests.length}/${tests.length} PASS.`);
}

async function testNotDue(): Promise<void> {
  let calls = 0;
  const coordinator = createCoordinator({
    now: [1_000],
    assembler: () => {
      calls++;
      return bundle([evaluator("infra", "investment")]);
    },
    schedule: { runImmediatelyWhenNoPreviousAttempt: false, minimumIntervalMs: 10_000 },
  });
  const record = await coordinator.runIfDue({ runState: "bitnode-rush", bottleneck: "money" });
  assertEqual(record.status, "not-due", "Expected not-due record.");
  assertEqual(calls, 0, "Assembler must not be called when not due.");
}

async function testInputUnavailable(): Promise<void> {
  const coordinator = createCoordinator({
    now: [1_000, 1_001],
    assembler: () => bundle([], "unavailable"),
  });
  const record = await coordinator.runIfDue({ runState: "bitnode-rush", bottleneck: "money" });
  assertEqual(record.status, "input-unavailable", "Expected input-unavailable.");
  assertEqual(record.advisoryResult, null, "Advisory cycle must not run.");
}

async function testSelectedDecisionNoReadiness(): Promise<void> {
  const coordinator = createCoordinator({
    now: [1_000, 1_003],
    assembler: () => bundle([evaluator("infra", "investment")]),
  });
  const record = await coordinator.runIfDue({ runState: "bitnode-rush", bottleneck: "money" });
  assertEqual(record.status, "completed", "Expected completed selected decision.");
  assertEqual(record.advisoryResult?.status, "readiness-not-evaluated", "Readiness must not be evaluated in v1.");
  assert(Boolean(record.advisoryResult?.decisionResult?.selectedDecision), "Expected selected decision.");
}

async function testAmbiguous(): Promise<void> {
  const coordinator = createCoordinator({
    now: [1_000, 1_003],
    assembler: () => bundle([
      evaluator("infra-a", "investment"),
      evaluator("infra-b", "investment"),
    ]),
  });
  const record = await coordinator.runIfDue({ runState: "bitnode-rush", bottleneck: "money" });
  assertEqual(record.status, "ambiguous", "Expected ambiguous runtime status.");
  assertEqual(record.advisoryResult?.decisionResult?.status, "ambiguous", "Nested decision result must be preserved.");
}

async function testEvaluatorFailure(): Promise<void> {
  const coordinator = createCoordinator({
    now: [1_000, 1_003],
    assembler: () => bundle([failingEvaluator()]),
  });
  const record = await coordinator.runIfDue({ runState: "bitnode-rush", bottleneck: "money" });
  assertEqual(record.status, "completed-without-decision", "Evaluation failure is a preserved advisory result, not a thrown runtime failure.");
  assertEqual(record.advisoryResult?.decisionResult?.status, "evaluation-failed", "Expected nested evaluation failure.");
}

async function testRetryState(): Promise<void> {
  const coordinator = createCoordinator({
    now: [1_000, 1_001, 1_500],
    assembler: () => bundle([], "unavailable"),
    schedule: { minimumIntervalMs: 0, failureRetryDelayMs: 2_000 },
  });
  await coordinator.runIfDue({ runState: "bitnode-rush", bottleneck: "money" });
  const second = await coordinator.runIfDue({ runState: "bitnode-rush", bottleneck: "money" });
  assertEqual(coordinator.getState().consecutiveFailures, 1, "Expected failure count.");
  assertEqual(second.status, "not-due", "Retry delay should block immediate retry.");
}

async function testDeterminism(): Promise<void> {
  const first = await createCoordinator({
    now: [1_000, 1_003],
    assembler: () => bundle([evaluator("infra", "investment")]),
  }).runIfDue({ runState: "bitnode-rush", bottleneck: "money" });
  const second = await createCoordinator({
    now: [1_000, 1_003],
    assembler: () => bundle([evaluator("infra", "investment")]),
  }).runIfDue({ runState: "bitnode-rush", bottleneck: "money" });
  assertEqual(JSON.stringify(first), JSON.stringify(second), "Expected deterministic records.");
}

function createCoordinator(options: {
  readonly now: readonly number[];
  readonly assembler: () => StrategicRuntimeInputBundle;
  readonly schedule?: Partial<ReturnType<typeof createDefaultStrategicRuntimeSchedule>>;
}): StrategicRuntimeCoordinator {
  let index = 0;
  const schedule = Object.freeze({
    ...createDefaultStrategicRuntimeSchedule(),
    minimumIntervalMs: 0,
    failureRetryDelayMs: 1_000,
    ...options.schedule,
  });
  const configuration = createDefaultStrategicRuntimeConfiguration({ schedule });
  const assembler = {
    assemble: options.assembler,
  } as unknown as StrategicRuntimeInputAssembler;

  return new StrategicRuntimeCoordinator(
    configuration,
    new StrategicRuntimeScheduler(),
    assembler,
    new InMemoryStrategicRuntimeDiagnosticsSink(),
    () => options.now[Math.min(index++, options.now.length - 1)] ?? 0
  );
}

function bundle(
  evaluators: readonly StrategicOpportunityEvaluator[],
  status: StrategicRuntimeInputBundle["status"] = "complete"
): StrategicRuntimeInputBundle {
  const usable = status === "complete" || status === "partial";

  return Object.freeze({
    assembledAt: 1_000,
    status,
    goal: usable ? "complete-bitnode" : null,
    progressionSnapshot: usable ? snapshot() : null,
    strategicContext: usable ? context() : null,
    runState: "bitnode-rush",
    bottleneck: "money",
    infrastructureEnabled: true,
    augmentationObservationStatus: null,
    augmentationSnapshot: null,
    augmentationPortfolio: null,
    opportunityEvaluators: Object.freeze([...evaluators]),
    readinessSnapshotSupplied: false,
    warnings: Object.freeze([]),
    errors: status === "unavailable" ? Object.freeze([{ code: "fixture-unavailable", message: "fixture", subject: undefined }]) : Object.freeze([]),
    explanation: `fixture ${status}`,
  });
}

function snapshot(): BitNodeProgressionSnapshot {
  return Object.freeze({
    bitNode: 5,
    runState: "bitnode-rush",
    hackingLevel: 100,
    worldDaemonReachable: true,
    worldDaemonRooted: true,
    worldDaemonRequiredHackingLevel: 1_000,
    worldDaemonBackdoored: false,
    worldDaemonDestroyed: undefined,
    observedAt: 1_000,
  });
}

function context(): StrategicEvaluationContext {
  return Object.freeze({
    availableMoney: 1_000_000_000_000,
    financialReserve: 0,
    horizonSeconds: 3_600,
    tacticalPhase: "bitnode-rush",
    strategicGoal: "complete-bitnode",
  });
}

function evaluator(id: string, strategicClass: StrategicOpportunity["strategicClass"]): StrategicOpportunityEvaluator {
  return Object.freeze({
    id,
    domain: "infrastructure" as const,
    evaluate: (evaluationContext: StrategicEvaluationContext): StrategicEvaluationResult => ({
      evaluatorId: id,
      domain: "infrastructure",
      status: "completed",
      executableOpportunities: [opportunity(id, strategicClass, evaluationContext)],
      theoreticalOpportunities: [],
      skippedReason: null,
      diagnostic: `${id} fixture opportunity`,
      errors: [],
    }),
  });
}

function failingEvaluator(): StrategicOpportunityEvaluator {
  return Object.freeze({
    id: "failing-evaluator",
    domain: "infrastructure" as const,
    evaluate: (): StrategicEvaluationResult => ({
      evaluatorId: "failing-evaluator",
      domain: "infrastructure",
      status: "failed",
      executableOpportunities: [],
      theoreticalOpportunities: [],
      skippedReason: null,
      diagnostic: "fixture failure",
      errors: [{ evaluatorId: "failing-evaluator", domain: "infrastructure", message: "fixture failure" }],
    }),
  });
}

function opportunity(
  id: string,
  strategicClass: StrategicOpportunity["strategicClass"],
  contextValue: StrategicEvaluationContext
): StrategicOpportunity {
  return {
    id: `opportunity:${id}`,
    domain: "infrastructure",
    title: id,
    cost: 1,
    expectedValue: 1,
    horizonSeconds: contextValue.horizonSeconds,
    impact: { ramGain: 1 },
    reason: `${id} reason`,
    strategicClass,
    objectives: ["increase-hacking-level"],
  };
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, received ${String(actual)}.`);
  }
}
