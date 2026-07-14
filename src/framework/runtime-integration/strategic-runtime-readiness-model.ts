import type {
  StrategicDecision,
  StrategicGoal,
  StrategicObjective,
} from "../strategy/strategic-decision";
import type {
  StrategicExecutionReadinessResult,
  StrategicExecutionReadinessSnapshot,
} from "../strategy/strategic-execution-readiness";
import type { StrategicRuntimeCycleRecord, StrategicRuntimeIssue } from "./strategic-runtime-model";

export interface StrategicRuntimeReadinessConfiguration {
  readonly maximumReadinessSnapshotAgeMs: number;
  readonly maximumSourceObservationAgeMs: number;
  readonly maximumDecisionAgeMs: number;
  readonly explanation: string;
}

export type StrategicRuntimeReadinessAssemblyStatus =
  | "complete"
  | "partial"
  | "unavailable"
  | "stale"
  | "invalid"
  | "failed";

export interface StrategicRuntimeReadinessAssemblyResult {
  readonly status: StrategicRuntimeReadinessAssemblyStatus;
  readonly sourceRuntimeCycleId: string;
  readonly advisoryCycleId: string | null;
  readonly decisionCycleId: string | null;
  readonly decisionId: string | null;
  readonly opportunityId: string | null;
  readonly domain: string | null;
  readonly strategicGoal: StrategicGoal | null;
  readonly activeObjective: StrategicObjective | null;
  readonly observedAt: number;
  readonly snapshot: StrategicExecutionReadinessSnapshot | null;
  readonly warnings: readonly StrategicRuntimeIssue[];
  readonly errors: readonly StrategicRuntimeIssue[];
  readonly explanation: string;
}

export type StrategicRuntimeReadinessRecordStatus =
  | "not-applicable"
  | "input-unavailable"
  | "evaluated-ready"
  | "evaluated-not-ready"
  | "stale"
  | "invalid"
  | "failed";

export interface StrategicRuntimeReadinessRecord {
  readonly id: string;
  readonly sourceRuntimeCycleId: string;
  readonly advisoryCycleId: string | null;
  readonly decisionCycleId: string | null;
  readonly decisionId: string | null;
  readonly opportunityId: string | null;
  readonly domain: string | null;
  readonly status: StrategicRuntimeReadinessRecordStatus;
  readonly attemptedAt: number;
  readonly completedAt: number;
  readonly durationMs: number;
  readonly selectedDecision: StrategicDecision | null;
  readonly assemblyResult: StrategicRuntimeReadinessAssemblyResult | null;
  readonly readinessResult: StrategicExecutionReadinessResult | null;
  readonly warnings: readonly StrategicRuntimeIssue[];
  readonly errors: readonly StrategicRuntimeIssue[];
  readonly explanation: string;
}

export interface StrategicRuntimeReadinessCoordinatorOptions {
  readonly runState: string | null;
}

export function createDefaultStrategicRuntimeReadinessConfiguration(
  overrides: Partial<StrategicRuntimeReadinessConfiguration> = {}
): StrategicRuntimeReadinessConfiguration {
  return Object.freeze({
    maximumReadinessSnapshotAgeMs: 30_000,
    maximumSourceObservationAgeMs: 30_000,
    maximumDecisionAgeMs: 10 * 60 * 1000,
    explanation: "Evaluate runtime readiness from fresh observations; decisions older than 10 minutes are stale.",
    ...overrides,
  });
}

export function selectedDecisionFromRuntimeRecord(
  record: StrategicRuntimeCycleRecord
): StrategicDecision | null {
  const decisionResult = record.advisoryResult?.decisionResult ?? null;
  if (record.status !== "completed") return null;
  if (record.advisoryResult?.status !== "readiness-not-evaluated") return null;
  if (decisionResult?.status !== "selected") return null;
  return decisionResult.selectedDecision ?? null;
}
