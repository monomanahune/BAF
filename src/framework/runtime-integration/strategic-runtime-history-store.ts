import {
  deriveStrategicRuntimeTransitions,
  extractRuntimeRecordFingerprintParts,
} from "./strategic-runtime-history-analyzer";
import type {
  StrategicRuntimeHistoryAppendResult,
  StrategicRuntimeHistoryEntry,
  StrategicRuntimeExecutionHistoryEntry,
  StrategicRuntimeHistoryPolicy,
  StrategicRuntimeReadinessHistoryEntry,
  StrategicRuntimeHistorySnapshot,
} from "./strategic-runtime-history-model";
import { createDefaultStrategicRuntimeHistoryPolicy } from "./strategic-runtime-history-model";
import type {
  StrategicRuntimeCycleRecord,
  StrategicRuntimeIssue,
} from "./strategic-runtime-model";
import { strategicRuntimeIssue } from "./strategic-runtime-model";
import type { StrategicRuntimeReadinessRecord } from "./strategic-runtime-readiness-model";
import type { StrategicRuntimeExecutionRecord } from "./strategic-runtime-execution-model";

export interface StrategicRuntimeHistoryStore {
  append(record: StrategicRuntimeCycleRecord): StrategicRuntimeHistoryAppendResult;
  appendReadiness(record: StrategicRuntimeReadinessRecord): StrategicRuntimeHistoryAppendResult;
  appendExecution(record: StrategicRuntimeExecutionRecord): StrategicRuntimeHistoryAppendResult;
  snapshot(): StrategicRuntimeHistorySnapshot;
  clear(): void;
}

export class InMemoryStrategicRuntimeHistoryStore implements StrategicRuntimeHistoryStore {
  private entries: StrategicRuntimeHistoryEntry[] = [];
  private readinessEntries: StrategicRuntimeReadinessHistoryEntry[] = [];
  private executionEntries: StrategicRuntimeExecutionHistoryEntry[] = [];
  private droppedCount = 0;
  private nextSequence = 1;

  constructor(
    private readonly policy: StrategicRuntimeHistoryPolicy = createDefaultStrategicRuntimeHistoryPolicy(),
    private readonly now: () => number = () => Date.now(),
    initialEntries: readonly StrategicRuntimeHistoryEntry[] = []
  ) {
    this.entries = [...initialEntries].sort(compareEntries);
    const maxSequence = this.entries.reduce((max, entry) => Math.max(max, entry.sequence), 0);
    this.nextSequence = maxSequence + 1;
  }

  append(record: StrategicRuntimeCycleRecord): StrategicRuntimeHistoryAppendResult {
    try {
      const policyErrors = validateStrategicRuntimeHistoryPolicy(this.policy);
      if (policyErrors.length > 0) {
        return appendResult({
          status: "invalid",
          entry: null,
          retainedCount: this.entries.length,
          droppedCount: this.droppedCount,
          trimmedCount: 0,
          skippedReason: null,
          warnings: [],
          errors: policyErrors,
          explanation: `Strategic runtime history policy is invalid: ${policyErrors[0]?.message ?? "unknown error"}`,
        });
      }

      const integrity = validateEntryIntegrity(this.entries);
      if (integrity.corruptionDiagnostics.length > 0) {
        return appendResult({
          status: "invalid",
          entry: null,
          retainedCount: this.entries.length,
          droppedCount: this.droppedCount,
          trimmedCount: 0,
          skippedReason: null,
          warnings: [],
          errors: integrity.corruptionDiagnostics.map((message) => strategicRuntimeIssue("history-corruption", message)),
          explanation: "Strategic runtime history append refused because retained history is corrupted.",
        });
      }

      const recordErrors = validateRecord(record);
      if (recordErrors.length > 0) {
        return appendResult({
          status: "invalid",
          entry: null,
          retainedCount: this.entries.length,
          droppedCount: this.droppedCount,
          trimmedCount: 0,
          skippedReason: null,
          warnings: [],
          errors: recordErrors,
          explanation: `Strategic runtime record is invalid: ${recordErrors[0]?.message ?? "unknown error"}`,
        });
      }

      if (!this.policy.retainNotDueRecords && record.status === "not-due") {
        return appendResult({
          status: "skipped",
          entry: null,
          retainedCount: this.entries.length,
          droppedCount: this.droppedCount,
          trimmedCount: 0,
          skippedReason: "not-due records are not retained by the history policy",
          warnings: [],
          errors: [],
          explanation: "Strategic runtime record skipped because it was not due.",
        });
      }

      const fingerprint = createStrategicRuntimeRecordFingerprint(record);
      const previous = this.entries[this.entries.length - 1] ?? null;

      if (
        this.policy.compactConsecutiveEquivalentRecords &&
        previous !== null &&
        previous.fingerprint === fingerprint
      ) {
        return appendResult({
          status: "skipped",
          entry: null,
          retainedCount: this.entries.length,
          droppedCount: this.droppedCount,
          trimmedCount: 0,
          skippedReason: "consecutive equivalent records are compacted by policy",
          warnings: [],
          errors: [],
          explanation: "Strategic runtime record skipped because it is equivalent to the previous retained record.",
        });
      }

      const sequence = this.nextSequence++;
      const transitions = previous
        ? deriveStrategicRuntimeTransitions(previous.sequence, previous.record, sequence, record)
        : Object.freeze([]);
      const entry = freezeEntry({
        sequence,
        appendedAt: this.now(),
        record,
        fingerprint,
        transition: transitions[0] ?? null,
        transitions,
        warnings: [],
      });

      this.entries.push(entry);
      this.entries.sort(compareEntries);
      const trimmedCount = this.applyRetention(record.attemptedAt);

      return appendResult({
        status: trimmedCount > 0 ? "trimmed" : "appended",
        entry,
        retainedCount: this.entries.length,
        droppedCount: this.droppedCount,
        trimmedCount,
        skippedReason: null,
        warnings: [],
        errors: [],
        explanation: trimmedCount > 0
          ? `Strategic runtime record appended and ${trimmedCount} old record(s) trimmed.`
          : "Strategic runtime record appended.",
      });
    } catch (error) {
      return appendResult({
        status: "failed",
        entry: null,
        retainedCount: this.entries.length,
        droppedCount: this.droppedCount,
        trimmedCount: 0,
        skippedReason: null,
        warnings: [],
        errors: [strategicRuntimeIssue("history-append-failed", error instanceof Error ? error.message : String(error))],
        explanation: "Strategic runtime history append failed unexpectedly.",
      });
    }
  }

  appendReadiness(record: StrategicRuntimeReadinessRecord): StrategicRuntimeHistoryAppendResult {
    try {
      const policyErrors = validateStrategicRuntimeHistoryPolicy(this.policy);
      if (policyErrors.length > 0) {
        return appendResult({
          status: "invalid",
          entry: null,
          retainedCount: this.entries.length + this.readinessEntries.length,
          droppedCount: this.droppedCount,
          trimmedCount: 0,
          skippedReason: null,
          warnings: [],
          errors: policyErrors,
          explanation: `Strategic runtime history policy is invalid: ${policyErrors[0]?.message ?? "unknown error"}`,
        });
      }

      const errors = validateReadinessRecord(record);
      if (errors.length > 0) {
        return appendResult({
          status: "invalid",
          entry: null,
          retainedCount: this.entries.length + this.readinessEntries.length,
          droppedCount: this.droppedCount,
          trimmedCount: 0,
          skippedReason: null,
          warnings: [],
          errors,
          explanation: `Strategic runtime readiness record is invalid: ${errors[0]?.message ?? "unknown error"}`,
        });
      }

      const entry = freezeReadinessEntry({
        sequence: this.nextSequence++,
        appendedAt: this.now(),
        record,
        fingerprint: createStrategicRuntimeReadinessFingerprint(record),
        warnings: [],
      });

      this.readinessEntries.push(entry);
      this.readinessEntries.sort(compareReadinessEntries);
      const trimmedCount = this.applyRetention(record.attemptedAt);

      return appendResult({
        status: trimmedCount > 0 ? "trimmed" : "appended",
        entry: null,
        retainedCount: this.entries.length + this.readinessEntries.length,
        droppedCount: this.droppedCount,
        trimmedCount,
        skippedReason: null,
        warnings: [],
        errors: [],
        explanation: trimmedCount > 0
          ? `Strategic runtime readiness record appended and ${trimmedCount} old record(s) trimmed.`
          : "Strategic runtime readiness record appended.",
      });
    } catch (error) {
      return appendResult({
        status: "failed",
        entry: null,
        retainedCount: this.entries.length + this.readinessEntries.length,
        droppedCount: this.droppedCount,
        trimmedCount: 0,
        skippedReason: null,
        warnings: [],
        errors: [strategicRuntimeIssue("readiness-history-append-failed", error instanceof Error ? error.message : String(error))],
        explanation: "Strategic runtime readiness history append failed unexpectedly.",
      });
    }
  }

  appendExecution(record: StrategicRuntimeExecutionRecord): StrategicRuntimeHistoryAppendResult {
    try {
      const policyErrors = validateStrategicRuntimeHistoryPolicy(this.policy);
      if (policyErrors.length > 0) {
        return appendResult({
          status: "invalid",
          entry: null,
          retainedCount: this.entries.length + this.readinessEntries.length + this.executionEntries.length,
          droppedCount: this.droppedCount,
          trimmedCount: 0,
          skippedReason: null,
          warnings: [],
          errors: policyErrors,
          explanation: `Strategic runtime history policy is invalid: ${policyErrors[0]?.message ?? "unknown error"}`,
        });
      }

      const errors = validateExecutionRecord(record);
      if (errors.length > 0) {
        return appendResult({
          status: "invalid",
          entry: null,
          retainedCount: this.entries.length + this.readinessEntries.length + this.executionEntries.length,
          droppedCount: this.droppedCount,
          trimmedCount: 0,
          skippedReason: null,
          warnings: [],
          errors,
          explanation: `Strategic runtime execution record is invalid: ${errors[0]?.message ?? "unknown error"}`,
        });
      }

      const entry = freezeExecutionEntry({
        sequence: this.nextSequence++,
        appendedAt: this.now(),
        record,
        fingerprint: createStrategicRuntimeExecutionFingerprint(record),
        warnings: [],
      });

      this.executionEntries.push(entry);
      this.executionEntries.sort(compareExecutionEntries);
      const trimmedCount = this.applyRetention(record.attemptedAt);

      return appendResult({
        status: trimmedCount > 0 ? "trimmed" : "appended",
        entry: null,
        retainedCount: this.entries.length + this.readinessEntries.length + this.executionEntries.length,
        droppedCount: this.droppedCount,
        trimmedCount,
        skippedReason: null,
        warnings: [],
        errors: [],
        explanation: trimmedCount > 0
          ? `Strategic runtime execution record appended and ${trimmedCount} old record(s) trimmed.`
          : "Strategic runtime execution record appended.",
      });
    } catch (error) {
      return appendResult({
        status: "failed",
        entry: null,
        retainedCount: this.entries.length + this.readinessEntries.length + this.executionEntries.length,
        droppedCount: this.droppedCount,
        trimmedCount: 0,
        skippedReason: null,
        warnings: [],
        errors: [strategicRuntimeIssue("execution-history-append-failed", error instanceof Error ? error.message : String(error))],
        explanation: "Strategic runtime execution history append failed unexpectedly.",
      });
    }
  }

  snapshot(): StrategicRuntimeHistorySnapshot {
    const createdAt = this.now();
    const ordered = [...this.entries].sort(compareEntries).map(freezeEntry);
    const integrity = validateEntryIntegrity(ordered);

    return Object.freeze({
      createdAt,
      policy: this.policy,
      retainedCount: ordered.length + this.readinessEntries.length + this.executionEntries.length,
      droppedCount: this.droppedCount,
      oldestSequence: oldestSequence(ordered, this.readinessEntries, this.executionEntries),
      newestSequence: newestSequence(ordered, this.readinessEntries, this.executionEntries),
      entries: Object.freeze(ordered),
      readinessEntries: Object.freeze([...this.readinessEntries].sort(compareReadinessEntries).map(freezeReadinessEntry)),
      executionEntries: Object.freeze([...this.executionEntries].sort(compareExecutionEntries).map(freezeExecutionEntry)),
      gaps: Object.freeze(integrity.gaps),
      corruptionDiagnostics: Object.freeze(integrity.corruptionDiagnostics),
      warnings: Object.freeze(integrity.warnings),
      explanation: ordered.length === 0
        ? "Strategic runtime history is empty."
        : `Strategic runtime history snapshot contains ${ordered.length} retained record(s).`,
    });
  }

  clear(): void {
    this.entries = [];
    this.readinessEntries = [];
    this.executionEntries = [];
    this.droppedCount = 0;
    this.nextSequence = 1;
  }

  private applyRetention(currentAttemptTimestamp: number): number {
    const before = this.entries.length + this.readinessEntries.length + this.executionEntries.length;

    if (this.policy.maxRecordAgeMs !== undefined) {
      const minimumAttemptAt = currentAttemptTimestamp - this.policy.maxRecordAgeMs;
      this.entries = this.entries.filter((entry) => entry.record.attemptedAt >= minimumAttemptAt);
      this.readinessEntries = this.readinessEntries.filter((entry) => entry.record.attemptedAt >= minimumAttemptAt);
      this.executionEntries = this.executionEntries.filter((entry) => entry.record.attemptedAt >= minimumAttemptAt);
    }

    this.entries.sort(compareEntries);
    this.readinessEntries.sort(compareReadinessEntries);
    this.executionEntries.sort(compareExecutionEntries);

    while (this.entries.length + this.readinessEntries.length + this.executionEntries.length > this.policy.maxRecordCount) {
      const oldestCycle = this.entries[0] ?? null;
      const oldestReadiness = this.readinessEntries[0] ?? null;
      const oldestExecution = this.executionEntries[0] ?? null;
      if (
        oldestReadiness &&
        (!oldestCycle || oldestReadiness.sequence < oldestCycle.sequence) &&
        (!oldestExecution || oldestReadiness.sequence < oldestExecution.sequence)
      ) {
        this.readinessEntries.shift();
      } else if (oldestExecution && (!oldestCycle || oldestExecution.sequence < oldestCycle.sequence)) {
        this.executionEntries.shift();
      } else {
        this.entries.shift();
      }
    }

    const trimmedCount = Math.max(0, before - this.entries.length - this.readinessEntries.length - this.executionEntries.length);
    this.droppedCount += trimmedCount;
    return trimmedCount;
  }
}

export function createStrategicRuntimeRecordFingerprint(record: StrategicRuntimeCycleRecord): string {
  return hashString(extractRuntimeRecordFingerprintParts(record).join("\n"));
}

export function createStrategicRuntimeReadinessFingerprint(record: StrategicRuntimeReadinessRecord): string {
  return hashString([
    `id=${record.id}`,
    `source=${record.sourceRuntimeCycleId}`,
    `status=${record.status}`,
    `decision=${record.decisionId ?? "none"}`,
    `opportunity=${record.opportunityId ?? "none"}`,
    `assembly=${record.assemblyResult?.status ?? "none"}`,
    `readiness=${record.readinessResult?.status ?? "none"}`,
    `errors=${record.errors.map((error) => `${error.code}:${error.subject ?? ""}:${error.message}`).sort().join(",")}`,
  ].join("\n"));
}

export function createStrategicRuntimeExecutionFingerprint(record: StrategicRuntimeExecutionRecord): string {
  return hashString([
    `id=${record.id}`,
    `source=${record.sourceRuntimeCycleId}`,
    `readiness=${record.readinessRecordId}`,
    `status=${record.status}`,
    `approval=${record.approvalDecision.status}`,
    `gateway=${record.gatewayResult?.status ?? "none"}`,
    `execution=${record.executionResult?.status ?? "none"}`,
    `decision=${record.decisionId ?? "none"}`,
    `opportunity=${record.opportunityId ?? "none"}`,
    `dryRun=${record.executionAttempt?.dryRun ?? "none"}`,
    `errors=${record.errors.map((error) => `${error.code}:${error.subject ?? ""}:${error.message}`).sort().join(",")}`,
  ].join("\n"));
}

export function validateStrategicRuntimeHistoryPolicy(
  policy: StrategicRuntimeHistoryPolicy
): readonly StrategicRuntimeIssue[] {
  const errors: StrategicRuntimeIssue[] = [];

  if (!Number.isInteger(policy.maxRecordCount) || policy.maxRecordCount <= 0) {
    errors.push(strategicRuntimeIssue("invalid-history-policy", "maxRecordCount must be a positive integer.", "maxRecordCount"));
  }

  if (policy.maxRecordAgeMs !== undefined && (!Number.isFinite(policy.maxRecordAgeMs) || policy.maxRecordAgeMs < 0)) {
    errors.push(strategicRuntimeIssue("invalid-history-policy", "maxRecordAgeMs must be finite and non-negative when configured.", "maxRecordAgeMs"));
  }

  if (policy.persistenceMode !== "process-local") {
    errors.push(strategicRuntimeIssue("invalid-history-policy", "Only process-local persistence is supported in v1.", "persistenceMode"));
  }

  if (policy.corruptionPolicy !== "report-only") {
    errors.push(strategicRuntimeIssue("invalid-history-policy", "Only report-only corruption handling is supported in v1.", "corruptionPolicy"));
  }

  return Object.freeze(errors);
}

function validateRecord(record: StrategicRuntimeCycleRecord): readonly StrategicRuntimeIssue[] {
  const errors: StrategicRuntimeIssue[] = [];

  if (!record.id) errors.push(strategicRuntimeIssue("invalid-history-record", "Record id is required.", "id"));
  if (!Number.isFinite(record.attemptedAt) || record.attemptedAt < 0) {
    errors.push(strategicRuntimeIssue("invalid-history-record", "Record attemptedAt must be finite and non-negative.", "attemptedAt"));
  }
  if (!Number.isFinite(record.completedAt) || record.completedAt < record.attemptedAt) {
    errors.push(strategicRuntimeIssue("invalid-history-record", "Record completedAt must be finite and greater than or equal to attemptedAt.", "completedAt"));
  }
  if (!Number.isFinite(record.durationMs) || record.durationMs < 0) {
    errors.push(strategicRuntimeIssue("invalid-history-record", "Record durationMs must be finite and non-negative.", "durationMs"));
  }

  return Object.freeze(errors);
}

function validateReadinessRecord(record: StrategicRuntimeReadinessRecord): readonly StrategicRuntimeIssue[] {
  const errors: StrategicRuntimeIssue[] = [];

  if (!record.id) errors.push(strategicRuntimeIssue("invalid-readiness-history-record", "Readiness record id is required.", "id"));
  if (!record.sourceRuntimeCycleId) errors.push(strategicRuntimeIssue("invalid-readiness-history-record", "Source runtime cycle id is required.", "sourceRuntimeCycleId"));
  if (!Number.isFinite(record.attemptedAt) || record.attemptedAt < 0) {
    errors.push(strategicRuntimeIssue("invalid-readiness-history-record", "Readiness record attemptedAt must be finite and non-negative.", "attemptedAt"));
  }
  if (!Number.isFinite(record.completedAt) || record.completedAt < record.attemptedAt) {
    errors.push(strategicRuntimeIssue("invalid-readiness-history-record", "Readiness record completedAt must be finite and greater than or equal to attemptedAt.", "completedAt"));
  }
  if (!Number.isFinite(record.durationMs) || record.durationMs < 0) {
    errors.push(strategicRuntimeIssue("invalid-readiness-history-record", "Readiness record durationMs must be finite and non-negative.", "durationMs"));
  }

  return Object.freeze(errors);
}

function validateExecutionRecord(record: StrategicRuntimeExecutionRecord): readonly StrategicRuntimeIssue[] {
  const errors: StrategicRuntimeIssue[] = [];

  if (!record.id) errors.push(strategicRuntimeIssue("invalid-execution-history-record", "Execution record id is required.", "id"));
  if (!record.sourceRuntimeCycleId) errors.push(strategicRuntimeIssue("invalid-execution-history-record", "Source runtime cycle id is required.", "sourceRuntimeCycleId"));
  if (!record.readinessRecordId) errors.push(strategicRuntimeIssue("invalid-execution-history-record", "Readiness record id is required.", "readinessRecordId"));
  if (!Number.isFinite(record.attemptedAt) || record.attemptedAt < 0) {
    errors.push(strategicRuntimeIssue("invalid-execution-history-record", "Execution record attemptedAt must be finite and non-negative.", "attemptedAt"));
  }
  if (!Number.isFinite(record.completedAt) || record.completedAt < record.attemptedAt) {
    errors.push(strategicRuntimeIssue("invalid-execution-history-record", "Execution record completedAt must be finite and greater than or equal to attemptedAt.", "completedAt"));
  }
  if (!Number.isFinite(record.durationMs) || record.durationMs < 0) {
    errors.push(strategicRuntimeIssue("invalid-execution-history-record", "Execution record durationMs must be finite and non-negative.", "durationMs"));
  }

  return Object.freeze(errors);
}

function validateEntryIntegrity(entries: readonly StrategicRuntimeHistoryEntry[]): {
  readonly gaps: readonly string[];
  readonly corruptionDiagnostics: readonly string[];
  readonly warnings: readonly StrategicRuntimeIssue[];
} {
  const ordered = [...entries].sort(compareEntries);
  const gaps: string[] = [];
  const corruptionDiagnostics: string[] = [];
  const seen = new Set<number>();

  for (let index = 0; index < ordered.length; index++) {
    const entry = ordered[index];
    if (seen.has(entry.sequence)) {
      corruptionDiagnostics.push(`duplicate sequence ${entry.sequence}`);
    }
    seen.add(entry.sequence);

    const previous = ordered[index - 1] ?? null;
    if (previous && entry.sequence !== previous.sequence + 1) {
      gaps.push(`gap between sequence ${previous.sequence} and ${entry.sequence}`);
    }

    const expectedFingerprint = createStrategicRuntimeRecordFingerprint(entry.record);
    if (entry.fingerprint !== expectedFingerprint) {
      corruptionDiagnostics.push(`fingerprint mismatch at sequence ${entry.sequence}`);
    }
  }

  return Object.freeze({
    gaps: Object.freeze(gaps),
    corruptionDiagnostics: Object.freeze(corruptionDiagnostics),
    warnings: Object.freeze(gaps.map((message) => strategicRuntimeIssue("history-sequence-gap", message))),
  });
}

function appendResult(input: StrategicRuntimeHistoryAppendResult): StrategicRuntimeHistoryAppendResult {
  return Object.freeze({
    ...input,
    warnings: Object.freeze([...input.warnings]),
    errors: Object.freeze([...input.errors]),
  });
}

function freezeEntry(input: StrategicRuntimeHistoryEntry): StrategicRuntimeHistoryEntry {
  return Object.freeze({
    ...input,
    transitions: Object.freeze([...input.transitions]),
    warnings: Object.freeze([...input.warnings]),
  });
}

function freezeReadinessEntry(input: StrategicRuntimeReadinessHistoryEntry): StrategicRuntimeReadinessHistoryEntry {
  return Object.freeze({
    ...input,
    warnings: Object.freeze([...input.warnings]),
  });
}

function freezeExecutionEntry(input: StrategicRuntimeExecutionHistoryEntry): StrategicRuntimeExecutionHistoryEntry {
  return Object.freeze({
    ...input,
    warnings: Object.freeze([...input.warnings]),
  });
}

function compareEntries(a: StrategicRuntimeHistoryEntry, b: StrategicRuntimeHistoryEntry): number {
  return a.sequence - b.sequence;
}

function compareReadinessEntries(a: StrategicRuntimeReadinessHistoryEntry, b: StrategicRuntimeReadinessHistoryEntry): number {
  return a.sequence - b.sequence;
}

function compareExecutionEntries(a: StrategicRuntimeExecutionHistoryEntry, b: StrategicRuntimeExecutionHistoryEntry): number {
  return a.sequence - b.sequence;
}

function newestSequence(
  entries: readonly StrategicRuntimeHistoryEntry[],
  readinessEntries: readonly StrategicRuntimeReadinessHistoryEntry[],
  executionEntries: readonly StrategicRuntimeExecutionHistoryEntry[]
): number | null {
  const sequences = [
    ...entries.map((entry) => entry.sequence),
    ...readinessEntries.map((entry) => entry.sequence),
    ...executionEntries.map((entry) => entry.sequence),
  ];
  return sequences.length === 0 ? null : Math.max(...sequences);
}

function oldestSequence(
  entries: readonly StrategicRuntimeHistoryEntry[],
  readinessEntries: readonly StrategicRuntimeReadinessHistoryEntry[],
  executionEntries: readonly StrategicRuntimeExecutionHistoryEntry[]
): number | null {
  const sequences = [
    ...entries.map((entry) => entry.sequence),
    ...readinessEntries.map((entry) => entry.sequence),
    ...executionEntries.map((entry) => entry.sequence),
  ];
  return sequences.length === 0 ? null : Math.min(...sequences);
}

function hashString(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
