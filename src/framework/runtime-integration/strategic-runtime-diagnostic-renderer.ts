import { StrategicRuntimeHistoryAnalyzer } from "./strategic-runtime-history-analyzer";
import type {
  StrategicRuntimeHistorySnapshot,
  StrategicRuntimeHistorySummary,
} from "./strategic-runtime-history-model";
import type { StrategicRuntimeCycleRecord } from "./strategic-runtime-model";

export type StrategicRuntimeHistoryRenderView =
  | "summary"
  | "latest"
  | "details"
  | "transitions"
  | "failures";

export interface StrategicRuntimeHistoryRenderOptions {
  readonly view?: StrategicRuntimeHistoryRenderView;
  readonly limit?: number;
  readonly status?: StrategicRuntimeCycleRecord["status"];
  readonly includeSizeEstimate?: boolean;
}

export class StrategicRuntimeDiagnosticRenderer {
  constructor(private readonly analyzer = new StrategicRuntimeHistoryAnalyzer()) {}

  render(
    snapshot: StrategicRuntimeHistorySnapshot,
    options: StrategicRuntimeHistoryRenderOptions = {}
  ): readonly string[] {
    const view = options.view ?? "summary";
    const summary = this.analyzer.analyze(snapshot);
    const lines = [
      ...renderHeader(snapshot, summary),
      ...renderIntegrity(snapshot),
    ];

    if (view === "summary") {
      lines.push(...renderSummary(summary));
    } else if (view === "latest") {
      const latest = snapshot.entries[snapshot.entries.length - 1] ?? null;
      lines.push(...(latest ? renderRecord(latest.record, latest.sequence, latest.fingerprint) : ["[HISTORY][LATEST] none"]));
    } else if (view === "details") {
      for (const entry of selectEntries(snapshot, options)) {
        lines.push(...renderRecord(entry.record, entry.sequence, entry.fingerprint));
        for (const transition of entry.transitions) {
          lines.push(`[HISTORY][TRANSITION] ${transition.kind} ${transition.previousSequence}->${transition.currentSequence} ${transition.previousValue ?? "none"} => ${transition.currentValue ?? "none"}`);
        }
      }
      for (const entry of snapshot.readinessEntries.slice(-(options.limit ?? snapshot.readinessEntries.length))) {
        lines.push(`[HISTORY][READINESS][RECORD] seq=${entry.sequence} status=${entry.record.status} id=${entry.record.id} source=${entry.record.sourceRuntimeCycleId} fingerprint=${entry.fingerprint}`);
        lines.push(`[HISTORY][READINESS][RESULT] assembly=${entry.record.assemblyResult?.status ?? "none"} readiness=${entry.record.readinessResult?.status ?? "none"} decision=${entry.record.decisionId ?? "none"} opportunity=${entry.record.opportunityId ?? "none"}`);
      }
      for (const entry of snapshot.executionEntries.slice(-(options.limit ?? snapshot.executionEntries.length))) {
        lines.push(`[HISTORY][EXECUTION][RECORD] seq=${entry.sequence} status=${entry.record.status} id=${entry.record.id} source=${entry.record.sourceRuntimeCycleId} fingerprint=${entry.fingerprint}`);
        lines.push(`[HISTORY][EXECUTION][RESULT] approval=${entry.record.approvalDecision.status} gateway=${entry.record.gatewayResult?.status ?? "none"} adapter=${entry.record.executionResult?.status ?? "none"} dryRun=${entry.record.executionAttempt?.dryRun ?? "none"} decision=${entry.record.decisionId ?? "none"} opportunity=${entry.record.opportunityId ?? "none"}`);
      }
    } else if (view === "transitions") {
      const transitions = summary.transitions.slice(-(options.limit ?? summary.transitions.length));
      if (transitions.length === 0) lines.push("[HISTORY][TRANSITIONS] none");
      for (const transition of transitions) {
        lines.push(`[HISTORY][TRANSITION] ${transition.kind} ${transition.previousSequence}->${transition.currentSequence} ${transition.previousValue ?? "none"} => ${transition.currentValue ?? "none"} | ${transition.explanation}`);
      }
    } else if (view === "failures") {
      const failures = selectEntries(snapshot, { ...options, status: undefined })
        .filter((entry) => entry.record.status === "failed" || entry.record.status === "input-unavailable" || entry.record.errors.length > 0);
      if (failures.length === 0) lines.push("[HISTORY][FAILURES] none");
      for (const entry of failures) {
        lines.push(...renderRecord(entry.record, entry.sequence, entry.fingerprint));
      }
    }

    if (options.includeSizeEstimate) {
      lines.push(`[HISTORY][SIZE] approxSerializedBytes=${estimateSerializedSize(snapshot)}`);
    }

    return Object.freeze(lines);
  }
}

function renderHeader(
  snapshot: StrategicRuntimeHistorySnapshot,
  summary: StrategicRuntimeHistorySummary
): string[] {
  return [
    `[HISTORY] retained=${snapshot.retainedCount} dropped=${snapshot.droppedCount} oldest=${snapshot.oldestSequence ?? "none"} newest=${snapshot.newestSequence ?? "none"}`,
    `[HISTORY][POLICY] max=${snapshot.policy.maxRecordCount} maxAgeMs=${snapshot.policy.maxRecordAgeMs ?? "none"} retainNotDue=${snapshot.policy.retainNotDueRecords} compact=${snapshot.policy.compactConsecutiveEquivalentRecords} persistence=${snapshot.policy.persistenceMode}`,
    `[HISTORY][SUMMARY] executed=${summary.executedCycleCount} notDue=${summary.notDueCount} inputUnavailable=${summary.inputUnavailableCount} completed=${summary.completedCount} noDecision=${summary.completedWithoutDecisionCount} ambiguous=${summary.ambiguousCount} failed=${summary.failedCount} recoveries=${summary.recoveryCount}`,
    `[HISTORY][LATEST] objective=${summary.latestObjective ?? "none"} decision=${summary.latestSelectedDecisionId ?? "none"} opportunity=${summary.latestSelectedOpportunityId ?? "none"} avgIntervalMs=${summary.averageIntervalMs ?? "none"}`,
    `[HISTORY][READINESS] ready=${summary.readinessRecordsByStatus["evaluated-ready"]} notReady=${summary.readinessRecordsByStatus["evaluated-not-ready"]} notApplicable=${summary.readinessRecordsByStatus["not-applicable"]} stale=${summary.readinessRecordsByStatus.stale} invalid=${summary.readinessRecordsByStatus.invalid} failed=${summary.readinessRecordsByStatus.failed} latest=${summary.latestReadinessStatus ?? "none"}`,
    `[HISTORY][EXECUTION] records=${snapshot.executionEntries.length} latest=${snapshot.executionEntries[snapshot.executionEntries.length - 1]?.record.status ?? "none"}`,
  ];
}

function renderIntegrity(snapshot: StrategicRuntimeHistorySnapshot): string[] {
  const lines: string[] = [];

  for (const gap of snapshot.gaps) {
    lines.push(`[HISTORY][GAP] ${gap}`);
  }

  for (const diagnostic of snapshot.corruptionDiagnostics) {
    lines.push(`[HISTORY][CORRUPTION] ${diagnostic}`);
  }

  for (const warning of snapshot.warnings) {
    lines.push(`[HISTORY][WARNING] ${warning.code}${warning.subject ? ` subject=${warning.subject}` : ""} | ${warning.message}`);
  }

  return lines;
}

function renderSummary(summary: StrategicRuntimeHistorySummary): string[] {
  return [
    `[HISTORY][STATUS] not-due=${summary.recordsByStatus["not-due"]} input-unavailable=${summary.recordsByStatus["input-unavailable"]} completed=${summary.recordsByStatus.completed} completed-without-decision=${summary.recordsByStatus["completed-without-decision"]} ambiguous=${summary.recordsByStatus.ambiguous} failed=${summary.recordsByStatus.failed}`,
    `[HISTORY][TRANSITIONS] count=${summary.transitions.length}`,
  ];
}

function renderRecord(
  record: StrategicRuntimeCycleRecord,
  sequence: number,
  fingerprint: string
): string[] {
  const decision = record.advisoryResult?.decisionResult?.selectedDecision ?? null;
  const objective = record.advisoryResult?.objectiveResult?.resolution?.selectedObjective ?? null;
  const executableOpportunities = record.advisoryResult?.decisionResult?.evaluatorResults
    .reduce((count, result) => count + result.executableOpportunities.length, 0) ?? 0;

  return [
    `[HISTORY][RECORD] seq=${sequence} status=${record.status} id=${record.id} fingerprint=${fingerprint}`,
    `[HISTORY][RECORD][TIME] attemptedAt=${record.attemptedAt} completedAt=${record.completedAt} durationMs=${record.durationMs}`,
    `[HISTORY][RECORD][SCHEDULE] status=${record.scheduling.status} due=${record.scheduling.due} retry=${record.scheduling.retryDelayActive} waitMs=${record.scheduling.waitMs}`,
    `[HISTORY][RECORD][INPUT] status=${record.input?.status ?? "none"} goal=${record.input?.goal ?? "none"} runState=${record.input?.runState ?? "none"} bottleneck=${record.input?.bottleneck ?? "none"}`,
    `[HISTORY][RECORD][ADVISORY] status=${record.advisoryResult?.status ?? "none"} objective=${objective ?? "none"} opportunities=${executableOpportunities} decision=${decision?.id ?? "none"} opportunity=${decision?.opportunityId ?? "none"}`,
    `[HISTORY][RECORD][ERRORS] warnings=${record.warnings.length} errors=${record.errors.length}`,
  ];
}

function selectEntries(
  snapshot: StrategicRuntimeHistorySnapshot,
  options: StrategicRuntimeHistoryRenderOptions
) {
  const filtered = options.status
    ? snapshot.entries.filter((entry) => entry.record.status === options.status)
    : [...snapshot.entries];
  return filtered.slice(-(options.limit ?? filtered.length));
}

function estimateSerializedSize(value: unknown): number {
  return JSON.stringify(value).length;
}
