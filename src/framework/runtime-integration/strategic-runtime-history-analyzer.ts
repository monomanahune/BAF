import type { StrategicDecisionCycleStatus } from "../strategy/strategic-evaluator";
import type {
  StrategicRuntimeCycleRecord,
  StrategicRuntimeCycleStatus,
} from "./strategic-runtime-model";
import type {
  StrategicRuntimeHistorySnapshot,
  StrategicRuntimeHistorySummary,
  StrategicRuntimeTransition,
  StrategicRuntimeTransitionKind,
} from "./strategic-runtime-history-model";
import type { StrategicRuntimeReadinessRecordStatus } from "./strategic-runtime-readiness-model";

interface RuntimeRecordFacts {
  readonly scheduleStatus: string;
  readonly inputStatus: string | null;
  readonly objectiveId: string | null;
  readonly selectedDecisionId: string | null;
  readonly selectedOpportunityId: string | null;
  readonly executableOpportunityIds: readonly string[];
  readonly ambiguous: boolean;
  readonly failure: boolean;
  readonly retryDelayActive: boolean;
}

const RUNTIME_STATUSES: readonly StrategicRuntimeCycleStatus[] = [
  "not-due",
  "input-unavailable",
  "completed",
  "completed-without-decision",
  "ambiguous",
  "failed",
];

const READINESS_STATUSES: readonly StrategicRuntimeReadinessRecordStatus[] = [
  "not-applicable",
  "input-unavailable",
  "evaluated-ready",
  "evaluated-not-ready",
  "stale",
  "invalid",
  "failed",
];

export class StrategicRuntimeHistoryAnalyzer {
  analyze(snapshot: StrategicRuntimeHistorySnapshot): StrategicRuntimeHistorySummary {
    const counts = createEmptyStatusCounts();
    const readinessCounts = createEmptyReadinessStatusCounts();
    const transitions = snapshot.entries.flatMap((entry) => [...entry.transitions]);
    const attemptedAtValues = snapshot.entries.map((entry) => entry.record.attemptedAt).sort((a, b) => a - b);
    let latestObjective: string | null = null;
    let latestSelectedDecisionId: string | null = null;
    let latestSelectedOpportunityId: string | null = null;

    for (const entry of snapshot.entries) {
      counts[entry.record.status]++;
      const facts = extractRuntimeRecordFacts(entry.record);

      if (facts.objectiveId) latestObjective = facts.objectiveId;
      if (facts.selectedDecisionId) latestSelectedDecisionId = facts.selectedDecisionId;
      if (facts.selectedOpportunityId) latestSelectedOpportunityId = facts.selectedOpportunityId;
    }

    for (const entry of snapshot.readinessEntries) {
      readinessCounts[entry.record.status]++;
    }

    return Object.freeze({
      totalRecords: snapshot.entries.length,
      recordsByStatus: Object.freeze(counts),
      executedCycleCount: snapshot.entries.filter((entry) => entry.record.status !== "not-due").length,
      notDueCount: counts["not-due"],
      inputUnavailableCount: counts["input-unavailable"],
      completedCount: counts.completed,
      completedWithoutDecisionCount: counts["completed-without-decision"],
      ambiguousCount: counts.ambiguous,
      failedCount: counts.failed,
      recoveryCount: transitions.filter((transition) => transition.kind === "failure-recovered").length,
      latestObjective,
      latestSelectedDecisionId,
      latestSelectedOpportunityId,
      averageIntervalMs: calculateAverageInterval(attemptedAtValues),
      transitions: Object.freeze(transitions),
      readinessRecordsByStatus: Object.freeze(readinessCounts),
      latestReadinessStatus: snapshot.readinessEntries[snapshot.readinessEntries.length - 1]?.record.status ?? null,
      explanation: snapshot.entries.length === 0
        ? "Strategic runtime history has no advisory cycle records."
        : `Strategic runtime history contains ${snapshot.entries.length} retained advisory cycle record(s).`,
    });
  }
}

export function deriveStrategicRuntimeTransitions(
  previousSequence: number,
  previous: StrategicRuntimeCycleRecord,
  currentSequence: number,
  current: StrategicRuntimeCycleRecord
): readonly StrategicRuntimeTransition[] {
  const before = extractRuntimeRecordFacts(previous);
  const after = extractRuntimeRecordFacts(current);
  const transitions: StrategicRuntimeTransition[] = [];

  addChanged(transitions, "schedule-status-changed", previousSequence, currentSequence, before.scheduleStatus, after.scheduleStatus, "Strategic runtime scheduler status changed.");
  addChanged(transitions, "input-status-changed", previousSequence, currentSequence, before.inputStatus, after.inputStatus, "Strategic runtime input status changed.");
  addSelectedChangedCleared(transitions, previousSequence, currentSequence, before.objectiveId, after.objectiveId, "objective", "Objective selection changed.");
  addSelectedChangedCleared(transitions, previousSequence, currentSequence, before.selectedDecisionId, after.selectedDecisionId, "decision", "Decision selection changed.");
  addBooleanTransition(transitions, "ambiguity-appeared", "ambiguity-cleared", previousSequence, currentSequence, before.ambiguous, after.ambiguous, "Strategic ambiguity appeared.", "Strategic ambiguity cleared.");
  addBooleanTransition(transitions, "failure-appeared", "failure-recovered", previousSequence, currentSequence, before.failure, after.failure, "Strategic runtime failure appeared.", "Strategic runtime failure recovered.");
  addBooleanTransition(transitions, "retry-delay-entered", "retry-delay-cleared", previousSequence, currentSequence, before.retryDelayActive, after.retryDelayActive, "Strategic runtime retry delay became active.", "Strategic runtime retry delay cleared.");

  for (const opportunityId of after.executableOpportunityIds) {
    if (!before.executableOpportunityIds.includes(opportunityId)) {
      transitions.push(transition("opportunity-appeared", previousSequence, currentSequence, null, opportunityId, "Executable strategic opportunity appeared."));
    }
  }

  for (const opportunityId of before.executableOpportunityIds) {
    if (!after.executableOpportunityIds.includes(opportunityId)) {
      transitions.push(transition("opportunity-disappeared", previousSequence, currentSequence, opportunityId, null, "Executable strategic opportunity disappeared."));
    }
  }

  if (before.selectedOpportunityId !== after.selectedOpportunityId) {
    if (before.selectedOpportunityId === null && after.selectedOpportunityId !== null) {
      transitions.push(transition("opportunity-appeared", previousSequence, currentSequence, null, after.selectedOpportunityId, "Selected strategic opportunity appeared."));
    } else if (before.selectedOpportunityId !== null && after.selectedOpportunityId === null) {
      transitions.push(transition("opportunity-disappeared", previousSequence, currentSequence, before.selectedOpportunityId, null, "Selected strategic opportunity disappeared."));
    }
  }

  return Object.freeze(transitions.sort(compareTransitions));
}

export function extractRuntimeRecordFingerprintParts(record: StrategicRuntimeCycleRecord): readonly string[] {
  const facts = extractRuntimeRecordFacts(record);
  const advisory = record.advisoryResult;

  return Object.freeze([
    `id=${record.id}`,
    `attemptedAt=${record.attemptedAt}`,
    `status=${record.status}`,
    `schedule=${facts.scheduleStatus}`,
    `input=${facts.inputStatus ?? "none"}`,
    `advisory=${advisory?.status ?? "none"}`,
    `objective=${facts.objectiveId ?? "none"}`,
    `decision=${facts.selectedDecisionId ?? "none"}`,
    `opportunity=${facts.selectedOpportunityId ?? "none"}`,
    `opportunities=${facts.executableOpportunityIds.join(",")}`,
    `errors=${record.errors.map((error) => `${error.code}:${error.subject ?? ""}:${error.message}`).sort().join(",")}`,
  ]);
}

function extractRuntimeRecordFacts(record: StrategicRuntimeCycleRecord): RuntimeRecordFacts {
  const decisionResult = record.advisoryResult?.decisionResult ?? null;
  const objectiveResult = record.advisoryResult?.objectiveResult ?? null;
  const selectedDecision = decisionResult?.selectedDecision ?? null;
  const executableOpportunityIds = decisionResult?.evaluatorResults
    .flatMap((result) => result.executableOpportunities.map((opportunity) => opportunity.id))
    .sort((a, b) => a.localeCompare(b)) ?? [];

  return Object.freeze({
    scheduleStatus: record.scheduling.status,
    inputStatus: record.input?.status ?? null,
    objectiveId: objectiveResult?.resolution?.selectedCandidate?.id
      ?? objectiveResult?.resolution?.selectedObjective
      ?? selectedDecision?.sourceOpportunity.objectives?.[0]
      ?? null,
    selectedDecisionId: selectedDecision?.id ?? null,
    selectedOpportunityId: selectedDecision?.opportunityId ?? null,
    executableOpportunityIds: Object.freeze(executableOpportunityIds),
    ambiguous: record.status === "ambiguous"
      || objectiveResult?.status === "ambiguous"
      || decisionResult?.status === "ambiguous",
    failure: record.status === "failed"
      || record.status === "input-unavailable"
      || record.errors.length > 0
      || record.advisoryResult?.status === "cycle-failed"
      || isDecisionEvaluationFailed(decisionResult?.status ?? null),
    retryDelayActive: record.scheduling.retryDelayActive,
  });
}

function isDecisionEvaluationFailed(status: StrategicDecisionCycleStatus | null): boolean {
  return status === "evaluation-failed";
}

function createEmptyStatusCounts(): Record<StrategicRuntimeCycleStatus, number> {
  return {
    "not-due": 0,
    "input-unavailable": 0,
    completed: 0,
    "completed-without-decision": 0,
    ambiguous: 0,
    failed: 0,
  };
}

function createEmptyReadinessStatusCounts(): Record<StrategicRuntimeReadinessRecordStatus, number> {
  return READINESS_STATUSES.reduce((accumulator, status) => {
    accumulator[status] = 0;
    return accumulator;
  }, {} as Record<StrategicRuntimeReadinessRecordStatus, number>);
}

function addChanged(
  transitions: StrategicRuntimeTransition[],
  kind: StrategicRuntimeTransitionKind,
  previousSequence: number,
  currentSequence: number,
  previousValue: string | null,
  currentValue: string | null,
  explanation: string
): void {
  if (previousValue !== currentValue) {
    transitions.push(transition(kind, previousSequence, currentSequence, previousValue, currentValue, explanation));
  }
}

function addSelectedChangedCleared(
  transitions: StrategicRuntimeTransition[],
  previousSequence: number,
  currentSequence: number,
  previousValue: string | null,
  currentValue: string | null,
  subject: "objective" | "decision",
  explanation: string
): void {
  if (previousValue === currentValue) return;

  if (previousValue === null && currentValue !== null) {
    transitions.push(transition(`${subject}-selected`, previousSequence, currentSequence, previousValue, currentValue, `${capitalize(subject)} selected.`));
    return;
  }

  if (previousValue !== null && currentValue === null) {
    transitions.push(transition(`${subject}-cleared`, previousSequence, currentSequence, previousValue, currentValue, `${capitalize(subject)} cleared.`));
    return;
  }

  transitions.push(transition(`${subject}-changed`, previousSequence, currentSequence, previousValue, currentValue, explanation));
}

function addBooleanTransition(
  transitions: StrategicRuntimeTransition[],
  appearedKind: StrategicRuntimeTransitionKind,
  clearedKind: StrategicRuntimeTransitionKind,
  previousSequence: number,
  currentSequence: number,
  previousValue: boolean,
  currentValue: boolean,
  appearedExplanation: string,
  clearedExplanation: string
): void {
  if (!previousValue && currentValue) {
    transitions.push(transition(appearedKind, previousSequence, currentSequence, "false", "true", appearedExplanation));
  } else if (previousValue && !currentValue) {
    transitions.push(transition(clearedKind, previousSequence, currentSequence, "true", "false", clearedExplanation));
  }
}

function transition(
  kind: StrategicRuntimeTransitionKind,
  previousSequence: number,
  currentSequence: number,
  previousValue: string | null,
  currentValue: string | null,
  explanation: string
): StrategicRuntimeTransition {
  return Object.freeze({
    kind,
    previousSequence,
    currentSequence,
    previousValue,
    currentValue,
    explanation,
  });
}

function calculateAverageInterval(values: readonly number[]): number | null {
  if (values.length < 2) return null;

  let total = 0;
  for (let index = 1; index < values.length; index++) {
    total += values[index] - values[index - 1];
  }

  return total / (values.length - 1);
}

function compareTransitions(a: StrategicRuntimeTransition, b: StrategicRuntimeTransition): number {
  return `${a.kind}|${a.previousValue ?? ""}|${a.currentValue ?? ""}`
    .localeCompare(`${b.kind}|${b.previousValue ?? ""}|${b.currentValue ?? ""}`);
}

function capitalize(value: string): string {
  return `${value.slice(0, 1).toUpperCase()}${value.slice(1)}`;
}
