import type { NS } from "@ns";
import { StrategicRuntimeHistoryAnalyzer } from "../runtime-integration/strategic-runtime-history-analyzer";
import {
  createDefaultStrategicRuntimeHistoryPolicy,
  type StrategicRuntimeHistoryEntry,
} from "../runtime-integration/strategic-runtime-history-model";
import {
  createStrategicRuntimeRecordFingerprint,
  InMemoryStrategicRuntimeHistoryStore,
} from "../runtime-integration/strategic-runtime-history-store";
import type {
  StrategicRuntimeCycleRecord,
  StrategicRuntimeCycleStatus,
} from "../runtime-integration/strategic-runtime-model";

type TestCase = Readonly<{ name: string; run: () => void }>;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "empty history snapshot is valid", run: testEmptyHistory },
    { name: "first append starts sequence at 1", run: testFirstAppend },
    { name: "multiple appends are monotonic", run: testMultipleAppends },
    { name: "initial entries are normalized by sequence", run: testInitialEntryOrdering },
    { name: "duplicate sequence is explicit corruption", run: testDuplicateSequence },
    { name: "sequence gap is diagnostic", run: testSequenceGap },
    { name: "max retention trims oldest records and counts drops", run: testMaxRetention },
    { name: "age retention keeps exact boundary", run: testAgeRetention },
    { name: "not-due retention is configurable", run: testNotDueRetention },
    { name: "equivalent record compaction is explicit", run: testEquivalentCompaction },
    { name: "fingerprint is stable and significant", run: testFingerprint },
    { name: "objective, decision, ambiguity, failure and retry transitions are derived", run: testTransitions },
    { name: "snapshot is immutable enough for callers", run: testSnapshotImmutability },
  ];
  let failures = 0;

  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] strategic-runtime-history-store: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] strategic-runtime-history-store: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} strategic runtime history store test(s) failed.`);
  }

  ns.tprint(`[TEST] strategic-runtime-history-store: ${tests.length}/${tests.length} PASS.`);
}

function testEmptyHistory(): void {
  const snapshot = new InMemoryStrategicRuntimeHistoryStore(policy(), () => 1_000).snapshot();
  assertEqual(snapshot.retainedCount, 0, "Expected no retained records.");
  assertEqual(snapshot.oldestSequence, null, "Expected no oldest sequence.");
  assertEqual(snapshot.corruptionDiagnostics.length, 0, "Empty history should not be corrupted.");
}

function testFirstAppend(): void {
  const store = new InMemoryStrategicRuntimeHistoryStore(policy(), () => 2_000);
  const result = store.append(record("one", 1_000));
  assertEqual(result.status, "appended", "Expected append.");
  assertEqual(result.entry?.sequence, 1, "Expected sequence 1.");
}

function testMultipleAppends(): void {
  const store = new InMemoryStrategicRuntimeHistoryStore(policy(), () => 2_000);
  store.append(record("one", 1_000));
  store.append(record("two", 2_000));
  store.append(record("three", 3_000));
  assertEqual(store.snapshot().entries.map((entry) => entry.sequence).join(","), "1,2,3", "Expected monotonic sequences.");
}

function testInitialEntryOrdering(): void {
  const first = entry(2, record("two", 2_000));
  const second = entry(1, record("one", 1_000));
  const snapshot = new InMemoryStrategicRuntimeHistoryStore(policy(), () => 3_000, [first, second]).snapshot();
  assertEqual(snapshot.entries.map((item) => item.sequence).join(","), "1,2", "Expected normalized order.");
}

function testDuplicateSequence(): void {
  const snapshot = new InMemoryStrategicRuntimeHistoryStore(policy(), () => 3_000, [
    entry(1, record("one", 1_000)),
    entry(1, record("duplicate", 2_000)),
  ]).snapshot();
  assert(snapshot.corruptionDiagnostics.some((diagnostic) => diagnostic.includes("duplicate sequence")), "Expected duplicate sequence corruption.");
}

function testSequenceGap(): void {
  const snapshot = new InMemoryStrategicRuntimeHistoryStore(policy(), () => 3_000, [
    entry(1, record("one", 1_000)),
    entry(3, record("three", 3_000)),
  ]).snapshot();
  assert(snapshot.gaps.some((gap) => gap.includes("1 and 3")), "Expected gap diagnostic.");
}

function testMaxRetention(): void {
  const store = new InMemoryStrategicRuntimeHistoryStore(policy({ maxRecordCount: 3 }), () => 10_000);
  store.append(record("one", 1_000));
  store.append(record("two", 2_000));
  store.append(record("three", 3_000));
  const result = store.append(record("four", 4_000));
  const snapshot = store.snapshot();
  assertEqual(result.status, "trimmed", "Expected trim.");
  assertEqual(snapshot.entries.map((item) => item.sequence).join(","), "2,3,4", "Expected oldest dropped.");
  assertEqual(snapshot.droppedCount, 1, "Expected dropped count.");
}

function testAgeRetention(): void {
  const store = new InMemoryStrategicRuntimeHistoryStore(policy({ maxRecordAgeMs: 1_000 }), () => 10_000);
  store.append(record("old", 8_999));
  store.append(record("boundary", 9_000));
  store.append(record("current", 10_000));
  const snapshot = store.snapshot();
  assertEqual(snapshot.entries.map((item) => item.record.id).join(","), "boundary,current", "Exact age boundary must be retained.");
}

function testNotDueRetention(): void {
  const skippedStore = new InMemoryStrategicRuntimeHistoryStore(policy({ retainNotDueRecords: false }), () => 1_000);
  const skipped = skippedStore.append(record("not-due", 1_000, { status: "not-due", scheduleStatus: "not-due" }));
  assertEqual(skipped.status, "skipped", "Expected not-due skip.");

  const retainedStore = new InMemoryStrategicRuntimeHistoryStore(policy({ retainNotDueRecords: true }), () => 1_000);
  const retained = retainedStore.append(record("not-due", 1_000, { status: "not-due", scheduleStatus: "not-due" }));
  assertEqual(retained.status, "appended", "Expected not-due retained.");
}

function testEquivalentCompaction(): void {
  const store = new InMemoryStrategicRuntimeHistoryStore(policy({ compactConsecutiveEquivalentRecords: true }), () => 1_000);
  const sample = record("same", 1_000);
  store.append(sample);
  const second = store.append(sample);
  assertEqual(second.status, "skipped", "Expected equivalent record compaction.");
}

function testFingerprint(): void {
  const first = record("same", 1_000);
  const second = record("same", 1_000);
  const changed = record("same", 1_000, { selectedDecisionId: "decision-b" });
  assertEqual(createStrategicRuntimeRecordFingerprint(first), createStrategicRuntimeRecordFingerprint(second), "Expected stable fingerprint.");
  assert(createStrategicRuntimeRecordFingerprint(first) !== createStrategicRuntimeRecordFingerprint(changed), "Expected significant change to affect fingerprint.");
}

function testTransitions(): void {
  const store = new InMemoryStrategicRuntimeHistoryStore(policy({ retainNotDueRecords: true }), () => 10_000);
  store.append(record("initial", 1_000, { status: "completed-without-decision" }));
  store.append(record("selected", 2_000, { selectedObjective: "increase-hacking-level", selectedDecisionId: "decision-a", selectedOpportunityId: "opportunity-a" }));
  store.append(record("changed", 2_500, { selectedObjective: "destroy-world-daemon", selectedDecisionId: "decision-b", selectedOpportunityId: "opportunity-b" }));
  store.append(record("ambiguous", 3_000, { status: "ambiguous", ambiguous: true }));
  store.append(record("failure", 4_000, { status: "input-unavailable", failed: true }));
  store.append(record("retry", 4_500, { status: "not-due", scheduleStatus: "not-due", retryDelayActive: true }));
  store.append(record("recovered", 6_000, { selectedObjective: "destroy-world-daemon", selectedDecisionId: "decision-c", selectedOpportunityId: "opportunity-c" }));

  const analysis = new StrategicRuntimeHistoryAnalyzer().analyze(store.snapshot());
  const kinds = analysis.transitions.map((transition) => transition.kind);
  assert(kinds.includes("objective-selected"), "Expected objective-selected transition.");
  assert(kinds.includes("objective-changed"), "Expected objective-changed transition.");
  assert(kinds.includes("decision-selected"), "Expected decision-selected transition.");
  assert(kinds.includes("decision-changed"), "Expected decision-changed transition.");
  assert(kinds.includes("ambiguity-appeared"), "Expected ambiguity-appeared transition.");
  assert(kinds.includes("ambiguity-cleared"), "Expected ambiguity-cleared transition.");
  assert(kinds.includes("failure-appeared"), "Expected failure-appeared transition.");
  assert(kinds.includes("failure-recovered"), "Expected failure-recovered transition.");
  assert(kinds.includes("retry-delay-entered"), "Expected retry-delay-entered transition.");
  assert(kinds.includes("retry-delay-cleared"), "Expected retry-delay-cleared transition.");
}

function testSnapshotImmutability(): void {
  const store = new InMemoryStrategicRuntimeHistoryStore(policy(), () => 1_000);
  store.append(record("one", 1_000));
  const snapshot = store.snapshot();
  assert(Object.isFrozen(snapshot), "Snapshot object should be frozen.");
  assert(Object.isFrozen(snapshot.entries), "Snapshot entries array should be frozen.");
  assert(Object.isFrozen(snapshot.entries[0]), "History entry should be frozen.");
}

function policy(overrides: Partial<ReturnType<typeof createDefaultStrategicRuntimeHistoryPolicy>> = {}) {
  return createDefaultStrategicRuntimeHistoryPolicy({
    retainNotDueRecords: true,
    ...overrides,
  });
}

function entry(sequence: number, cycleRecord: StrategicRuntimeCycleRecord): StrategicRuntimeHistoryEntry {
  return Object.freeze({
    sequence,
    appendedAt: cycleRecord.completedAt,
    record: cycleRecord,
    fingerprint: createStrategicRuntimeRecordFingerprint(cycleRecord),
    transition: null,
    transitions: Object.freeze([]),
    warnings: Object.freeze([]),
  });
}

function record(
  id: string,
  attemptedAt: number,
  overrides: Partial<{
    readonly status: StrategicRuntimeCycleStatus;
    readonly scheduleStatus: StrategicRuntimeCycleRecord["scheduling"]["status"];
    readonly inputStatus: NonNullable<StrategicRuntimeCycleRecord["input"]>["status"];
    readonly selectedObjective: string | null;
    readonly selectedDecisionId: string | null;
    readonly selectedOpportunityId: string | null;
    readonly ambiguous: boolean;
    readonly failed: boolean;
    readonly retryDelayActive: boolean;
  }> = {}
): StrategicRuntimeCycleRecord {
  const status = overrides.status ?? "completed";
  const selectedObjective = overrides.selectedObjective ?? null;
  const selectedDecisionId = overrides.selectedDecisionId ?? null;
  const selectedOpportunityId = overrides.selectedOpportunityId ?? null;
  const failed = overrides.failed ?? false;

  return Object.freeze({
    id,
    attemptedAt,
    completedAt: attemptedAt + 1,
    durationMs: 1,
    scheduling: Object.freeze({
      status: overrides.scheduleStatus ?? "due",
      evaluatedAt: attemptedAt,
      due: (overrides.scheduleStatus ?? "due") === "due",
      nextEligibleAt: attemptedAt,
      waitMs: 0,
      retryDelayActive: overrides.retryDelayActive ?? false,
      explanation: "fixture schedule",
      errors: Object.freeze([]),
    }),
    input: Object.freeze({
      assembledAt: attemptedAt,
      status: overrides.inputStatus ?? "complete",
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
      explanation: "fixture input",
    }),
    advisoryResult: Object.freeze({
      status: selectedDecisionId ? "readiness-not-evaluated" : "decision-unavailable",
      goal: "complete-bitnode",
      stoppedAt: selectedDecisionId ? "readiness" : "decision",
      objectiveResult: Object.freeze({
        cycleId: `${id}:objective`,
        status: selectedObjective ? "selected" : "no-objective",
        goal: "complete-bitnode",
        sourceId: "fixture",
        snapshotMetadata: Object.freeze({}),
        candidates: Object.freeze([]),
        sourceWarnings: Object.freeze([]),
        sourceDiagnostics: Object.freeze([]),
        unavailableFacts: Object.freeze([]),
        sourceExplanation: null,
        resolution: Object.freeze({
          goal: "complete-bitnode",
          status: selectedObjective ? "selected" : "no-objective",
          candidates: Object.freeze([]),
          eligibleCandidates: Object.freeze([]),
          remainingCandidates: Object.freeze([]),
          excludedCandidates: Object.freeze([]),
          selectedCandidate: null,
          selectedObjective,
          candidateSnapshots: Object.freeze([]),
          appliedCriteria: Object.freeze([]),
          skippedCriteria: Object.freeze([]),
          ambiguityReason: overrides.ambiguous ? "fixture ambiguity" : null,
          diagnostic: "fixture objective",
          errors: Object.freeze([]),
        }),
        resolvedContext: null,
        errors: Object.freeze([]),
        explanation: "fixture objective",
      }),
      decisionResult: Object.freeze({
        cycleId: `${id}:decision`,
        status: overrides.ambiguous ? "ambiguous" : selectedDecisionId ? "selected" : failed ? "evaluation-failed" : "no-opportunity",
        context: Object.freeze({ availableMoney: 1, financialReserve: 0, horizonSeconds: 1 }),
        evaluatorResults: selectedOpportunityId ? [{
          evaluatorId: "fixture",
          domain: "infrastructure" as const,
          status: "completed" as const,
          executableOpportunities: [{
            id: selectedOpportunityId,
            domain: "infrastructure" as const,
            title: "fixture opportunity",
            cost: 1,
            expectedValue: 1,
            horizonSeconds: 1,
            impact: Object.freeze({ ramGain: 1 }),
            reason: "fixture",
          }],
          theoreticalOpportunities: [],
          skippedReason: null,
          diagnostic: "fixture",
          errors: [],
        }] : [],
        executableOpportunityCount: selectedOpportunityId ? 1 : 0,
        selectedDecision: selectedDecisionId && selectedOpportunityId ? Object.freeze({
          id: selectedDecisionId,
          cycleId: `${id}:decision`,
          kind: "investment" as const,
          domain: "infrastructure" as const,
          opportunityId: selectedOpportunityId,
          sourceOpportunity: Object.freeze({
            id: selectedOpportunityId,
            domain: "infrastructure" as const,
            title: "fixture opportunity",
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
        diagnostic: "fixture decision",
        ambiguityReasons: overrides.ambiguous ? ["fixture ambiguity"] : [],
        errors: failed ? [{ evaluatorId: "fixture", domain: "infrastructure" as const, message: "fixture failure" }] : [],
      }),
      readinessResult: null,
      warnings: Object.freeze([]),
      errors: Object.freeze([]),
      explanation: "fixture advisory",
    }),
    status,
    warnings: Object.freeze([]),
    errors: failed ? Object.freeze([{ code: "fixture-failure", message: "fixture failure" }]) : Object.freeze([]),
    explanation: "fixture record",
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
