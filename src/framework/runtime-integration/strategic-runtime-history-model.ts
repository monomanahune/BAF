import type {
  StrategicRuntimeCycleRecord,
  StrategicRuntimeCycleStatus,
  StrategicRuntimeIssue,
} from "./strategic-runtime-model";
import type {
  StrategicRuntimeReadinessRecord,
  StrategicRuntimeReadinessRecordStatus,
} from "./strategic-runtime-readiness-model";
import type { StrategicRuntimeExecutionRecord } from "./strategic-runtime-execution-model";

export type StrategicRuntimeHistoryPersistenceMode = "process-local";

export type StrategicRuntimeHistoryCorruptionPolicy = "report-only";

export interface StrategicRuntimeHistoryPolicy {
  readonly maxRecordCount: number;
  readonly maxRecordAgeMs?: number;
  readonly retainNotDueRecords: boolean;
  readonly compactConsecutiveEquivalentRecords: boolean;
  readonly persistenceMode: StrategicRuntimeHistoryPersistenceMode;
  readonly corruptionPolicy: StrategicRuntimeHistoryCorruptionPolicy;
  readonly explanation: string;
}

export type StrategicRuntimeHistoryAppendStatus =
  | "appended"
  | "skipped"
  | "trimmed"
  | "invalid"
  | "persistence-failed"
  | "failed";

export type StrategicRuntimeTransitionKind =
  | "schedule-status-changed"
  | "input-status-changed"
  | "objective-selected"
  | "objective-changed"
  | "objective-cleared"
  | "opportunity-appeared"
  | "opportunity-disappeared"
  | "decision-selected"
  | "decision-changed"
  | "decision-cleared"
  | "ambiguity-appeared"
  | "ambiguity-cleared"
  | "failure-appeared"
  | "failure-recovered"
  | "retry-delay-entered"
  | "retry-delay-cleared";

export interface StrategicRuntimeTransition {
  readonly kind: StrategicRuntimeTransitionKind;
  readonly previousSequence: number;
  readonly currentSequence: number;
  readonly previousValue: string | null;
  readonly currentValue: string | null;
  readonly explanation: string;
}

export interface StrategicRuntimeHistoryEntry {
  readonly sequence: number;
  readonly appendedAt: number;
  readonly record: StrategicRuntimeCycleRecord;
  readonly fingerprint: string;
  readonly transition: StrategicRuntimeTransition | null;
  readonly transitions: readonly StrategicRuntimeTransition[];
  readonly warnings: readonly StrategicRuntimeIssue[];
}

export interface StrategicRuntimeReadinessHistoryEntry {
  readonly sequence: number;
  readonly appendedAt: number;
  readonly record: StrategicRuntimeReadinessRecord;
  readonly fingerprint: string;
  readonly warnings: readonly StrategicRuntimeIssue[];
}

export interface StrategicRuntimeExecutionHistoryEntry {
  readonly sequence: number;
  readonly appendedAt: number;
  readonly record: StrategicRuntimeExecutionRecord;
  readonly fingerprint: string;
  readonly warnings: readonly StrategicRuntimeIssue[];
}

export interface StrategicRuntimeHistoryAppendResult {
  readonly status: StrategicRuntimeHistoryAppendStatus;
  readonly entry: StrategicRuntimeHistoryEntry | null;
  readonly retainedCount: number;
  readonly droppedCount: number;
  readonly trimmedCount: number;
  readonly skippedReason: string | null;
  readonly warnings: readonly StrategicRuntimeIssue[];
  readonly errors: readonly StrategicRuntimeIssue[];
  readonly explanation: string;
}

export interface StrategicRuntimeHistorySnapshot {
  readonly createdAt: number;
  readonly policy: StrategicRuntimeHistoryPolicy;
  readonly retainedCount: number;
  readonly droppedCount: number;
  readonly oldestSequence: number | null;
  readonly newestSequence: number | null;
  readonly entries: readonly StrategicRuntimeHistoryEntry[];
  readonly readinessEntries: readonly StrategicRuntimeReadinessHistoryEntry[];
  readonly executionEntries: readonly StrategicRuntimeExecutionHistoryEntry[];
  readonly gaps: readonly string[];
  readonly corruptionDiagnostics: readonly string[];
  readonly warnings: readonly StrategicRuntimeIssue[];
  readonly explanation: string;
}

export interface StrategicRuntimeHistorySummary {
  readonly totalRecords: number;
  readonly recordsByStatus: Readonly<Record<StrategicRuntimeCycleStatus, number>>;
  readonly executedCycleCount: number;
  readonly notDueCount: number;
  readonly inputUnavailableCount: number;
  readonly completedCount: number;
  readonly completedWithoutDecisionCount: number;
  readonly ambiguousCount: number;
  readonly failedCount: number;
  readonly recoveryCount: number;
  readonly latestObjective: string | null;
  readonly latestSelectedDecisionId: string | null;
  readonly latestSelectedOpportunityId: string | null;
  readonly averageIntervalMs: number | null;
  readonly transitions: readonly StrategicRuntimeTransition[];
  readonly readinessRecordsByStatus: Readonly<Record<StrategicRuntimeReadinessRecordStatus, number>>;
  readonly latestReadinessStatus: StrategicRuntimeReadinessRecordStatus | null;
  readonly explanation: string;
}

export function createDefaultStrategicRuntimeHistoryPolicy(
  overrides: Partial<StrategicRuntimeHistoryPolicy> = {}
): StrategicRuntimeHistoryPolicy {
  return Object.freeze({
    maxRecordCount: 50,
    maxRecordAgeMs: undefined,
    retainNotDueRecords: false,
    compactConsecutiveEquivalentRecords: false,
    persistenceMode: "process-local",
    corruptionPolicy: "report-only",
    explanation: "Keep the last 50 advisory runtime records in process-local memory; skip not-due records by default.",
    ...overrides,
  });
}
