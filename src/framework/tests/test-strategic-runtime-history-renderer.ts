import type { NS } from "@ns";
import { StrategicRuntimeDiagnosticRenderer } from "../runtime-integration/strategic-runtime-diagnostic-renderer";
import { createDefaultStrategicRuntimeHistoryPolicy } from "../runtime-integration/strategic-runtime-history-model";
import { InMemoryStrategicRuntimeHistoryStore } from "../runtime-integration/strategic-runtime-history-store";
import type { StrategicRuntimeCycleRecord } from "../runtime-integration/strategic-runtime-model";

type TestCase = Readonly<{ name: string; run: () => void }>;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "summary rendering is deterministic", run: testSummaryDeterminism },
    { name: "latest view renders one latest record", run: testLatestView },
    { name: "detail view respects limit and status", run: testDetailFiltering },
    { name: "transition view renders factual transitions", run: testTransitionView },
    { name: "failure view only renders failures", run: testFailureView },
    { name: "size estimate is displayed", run: testSizeEstimate },
  ];
  let failures = 0;

  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] strategic-runtime-history-renderer: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] strategic-runtime-history-renderer: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} strategic runtime history renderer test(s) failed.`);
  }

  ns.tprint(`[TEST] strategic-runtime-history-renderer: ${tests.length}/${tests.length} PASS.`);
}

function testSummaryDeterminism(): void {
  const snapshot = sampleStore().snapshot();
  const renderer = new StrategicRuntimeDiagnosticRenderer();
  const first = renderer.render(snapshot, { view: "summary" }).join("\n");
  const second = renderer.render(snapshot, { view: "summary" }).join("\n");
  assertEqual(first, second, "Expected deterministic rendering.");
}

function testLatestView(): void {
  const lines = new StrategicRuntimeDiagnosticRenderer().render(sampleStore().snapshot(), { view: "latest" });
  assert(lines.some((line) => line.includes("[HISTORY][RECORD]") && line.includes("seq=3")), "Expected latest record sequence.");
}

function testDetailFiltering(): void {
  const lines = new StrategicRuntimeDiagnosticRenderer().render(sampleStore().snapshot(), {
    view: "details",
    limit: 1,
    status: "completed",
  });
  assert(lines.some((line) => line.includes("status=completed")), "Expected completed detail.");
  assert(!lines.some((line) => line.includes("status=failed")), "Expected failed record filtered out.");
}

function testTransitionView(): void {
  const lines = new StrategicRuntimeDiagnosticRenderer().render(sampleStore().snapshot(), { view: "transitions" });
  assert(lines.some((line) => line.includes("[HISTORY][TRANSITION]")), "Expected transition line.");
}

function testFailureView(): void {
  const lines = new StrategicRuntimeDiagnosticRenderer().render(sampleStore().snapshot(), { view: "failures" });
  assert(lines.some((line) => line.includes("status=failed")), "Expected failed record.");
  assert(!lines.some((line) => line.includes("status=completed-without-decision")), "Expected non-failure omitted.");
}

function testSizeEstimate(): void {
  const lines = new StrategicRuntimeDiagnosticRenderer().render(sampleStore().snapshot(), {
    view: "summary",
    includeSizeEstimate: true,
  });
  assert(lines.some((line) => line.includes("[HISTORY][SIZE]")), "Expected size estimate.");
}

function sampleStore(): InMemoryStrategicRuntimeHistoryStore {
  const store = new InMemoryStrategicRuntimeHistoryStore(createDefaultStrategicRuntimeHistoryPolicy({
    retainNotDueRecords: true,
  }), () => 10_000);
  store.append(record("one", 1_000, "completed-without-decision"));
  store.append(record("two", 2_000, "completed", "decision-1", "opportunity-1"));
  store.append(record("three", 3_000, "failed"));
  return store;
}

function record(
  id: string,
  attemptedAt: number,
  status: StrategicRuntimeCycleRecord["status"],
  decisionId: string | null = null,
  opportunityId: string | null = null
): StrategicRuntimeCycleRecord {
  return Object.freeze({
    id,
    attemptedAt,
    completedAt: attemptedAt + 1,
    durationMs: 1,
    scheduling: Object.freeze({
      status: "due",
      evaluatedAt: attemptedAt,
      due: true,
      nextEligibleAt: attemptedAt,
      waitMs: 0,
      retryDelayActive: false,
      explanation: "fixture",
      errors: Object.freeze([]),
    }),
    input: Object.freeze({
      assembledAt: attemptedAt,
      status: "complete",
      goal: "complete-bitnode",
      progressionSnapshot: null,
      strategicContext: null,
      runState: "bitnode-rush",
      bottleneck: "finish-bitnode",
      infrastructureEnabled: true,
      augmentationObservationStatus: null,
      augmentationSnapshot: null,
      augmentationPortfolio: null,
      opportunityEvaluators: Object.freeze([]),
      readinessSnapshotSupplied: false,
      warnings: Object.freeze([]),
      errors: Object.freeze([]),
      explanation: "fixture",
    }),
    advisoryResult: Object.freeze({
      status: decisionId ? "readiness-not-evaluated" : "decision-unavailable",
      goal: "complete-bitnode",
      stoppedAt: decisionId ? "readiness" : "decision",
      objectiveResult: null,
      decisionResult: Object.freeze({
        cycleId: `${id}:decision`,
        status: decisionId ? "selected" : "no-opportunity",
        context: Object.freeze({ availableMoney: 1, financialReserve: 0, horizonSeconds: 1 }),
        evaluatorResults: [],
        executableOpportunityCount: opportunityId ? 1 : 0,
        selectedDecision: decisionId && opportunityId ? Object.freeze({
          id: decisionId,
          cycleId: `${id}:decision`,
          kind: "investment" as const,
          domain: "infrastructure" as const,
          opportunityId,
          sourceOpportunity: Object.freeze({
            id: opportunityId,
            domain: "infrastructure" as const,
            title: "fixture",
            cost: 1,
            expectedValue: 1,
            horizonSeconds: 1,
            impact: Object.freeze({ ramGain: 1 }),
            reason: "fixture",
          }),
          status: "recommended" as const,
          priority: 0,
          cost: 1,
          expectedValue: 1,
          roi: 1,
          reserveRequired: 0,
          impact: Object.freeze({ ramGain: 1 }),
          reason: "fixture",
          originalReason: "fixture",
        }) : null,
        comparisonResult: null,
        diagnostic: "fixture",
        ambiguityReasons: [],
        errors: [],
      }),
      readinessResult: null,
      warnings: Object.freeze([]),
      errors: Object.freeze([]),
      explanation: "fixture",
    }),
    status,
    warnings: Object.freeze([]),
    errors: status === "failed" ? Object.freeze([{ code: "fixture", message: "failed" }]) : Object.freeze([]),
    explanation: "fixture",
  });
}

function assert(value: boolean, message: string): void {
  if (!value) throw new Error(message);
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, received ${String(actual)}.`);
  }
}
