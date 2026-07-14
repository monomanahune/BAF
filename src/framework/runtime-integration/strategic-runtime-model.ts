import type {
  AugmentationSnapshot,
  AugmentationObservationStatus,
} from "../augmentations/augmentation-observation";
import type { AugmentationTargetPortfolio } from "../augmentations/augmentation-target-portfolio";
import type { BitNodeProgressionSnapshot } from "../progression/bitnode-progression-snapshot";
import type {
  StrategicAdvisoryCycleResult,
} from "../strategy/strategic-advisory-cycle";
import type {
  StrategicEvaluationContext,
  StrategicGoal,
} from "../strategy/strategic-decision";
import type { StrategicOpportunityEvaluator } from "../strategy/strategic-evaluator";

export interface StrategicRuntimeSchedule {
  readonly enabled: boolean;
  readonly runImmediatelyWhenNoPreviousAttempt: boolean;
  readonly minimumIntervalMs: number;
  readonly failureRetryDelayMs: number;
  readonly maximumInputAgeMs: number;
  readonly maximumReusableResultAgeMs: number;
  readonly explanation: string;
}

export type StrategicRuntimeScheduleStatus =
  | "due"
  | "not-due"
  | "disabled"
  | "invalid";

export interface StrategicRuntimeSchedulingDecision {
  readonly status: StrategicRuntimeScheduleStatus;
  readonly evaluatedAt: number;
  readonly due: boolean;
  readonly nextEligibleAt: number | null;
  readonly waitMs: number;
  readonly retryDelayActive: boolean;
  readonly explanation: string;
  readonly errors: readonly StrategicRuntimeIssue[];
}

export interface StrategicRuntimeState {
  readonly lastAttemptAt: number | null;
  readonly lastSuccessAt: number | null;
  readonly lastCycleId: string | null;
  readonly lastStatus: StrategicRuntimeCycleStatus | null;
  readonly consecutiveFailures: number;
  readonly nextEligibleAt: number | null;
  readonly lastRecord: StrategicRuntimeCycleRecord | null;
}

export type StrategicRuntimeInputStatus =
  | "complete"
  | "partial"
  | "unavailable"
  | "stale"
  | "invalid"
  | "failed";

export interface StrategicRuntimeIssue {
  readonly code: string;
  readonly message: string;
  readonly subject?: string;
}

export interface StrategicRuntimeInputBundle {
  readonly assembledAt: number;
  readonly status: StrategicRuntimeInputStatus;
  readonly goal: StrategicGoal | null;
  readonly progressionSnapshot: Readonly<BitNodeProgressionSnapshot> | null;
  readonly strategicContext: StrategicEvaluationContext | null;
  readonly runState: string | null;
  readonly bottleneck: string | null;
  readonly infrastructureEnabled: boolean;
  readonly augmentationObservationStatus: AugmentationObservationStatus | null;
  readonly augmentationSnapshot: AugmentationSnapshot | null;
  readonly augmentationPortfolio: AugmentationTargetPortfolio | null;
  readonly opportunityEvaluators: readonly StrategicOpportunityEvaluator[];
  readonly readinessSnapshotSupplied: false;
  readonly warnings: readonly StrategicRuntimeIssue[];
  readonly errors: readonly StrategicRuntimeIssue[];
  readonly explanation: string;
}

export type StrategicRuntimeCycleStatus =
  | "not-due"
  | "input-unavailable"
  | "completed"
  | "completed-without-decision"
  | "ambiguous"
  | "failed";

export interface StrategicRuntimeCycleRecord {
  readonly id: string;
  readonly attemptedAt: number;
  readonly completedAt: number;
  readonly durationMs: number;
  readonly scheduling: StrategicRuntimeSchedulingDecision;
  readonly input: StrategicRuntimeInputBundle | null;
  readonly advisoryResult: StrategicAdvisoryCycleResult | null;
  readonly status: StrategicRuntimeCycleStatus;
  readonly warnings: readonly StrategicRuntimeIssue[];
  readonly errors: readonly StrategicRuntimeIssue[];
  readonly explanation: string;
}

export interface StrategicRuntimeConfiguration {
  readonly goal: StrategicGoal | null;
  readonly schedule: StrategicRuntimeSchedule;
  readonly financialReserve: number;
  readonly horizonSeconds: number;
  readonly augmentationPortfolio?: AugmentationTargetPortfolio;
}

export function createInitialStrategicRuntimeState(): StrategicRuntimeState {
  return Object.freeze({
    lastAttemptAt: null,
    lastSuccessAt: null,
    lastCycleId: null,
    lastStatus: null,
    consecutiveFailures: 0,
    nextEligibleAt: null,
    lastRecord: null,
  });
}

export function createDefaultStrategicRuntimeSchedule(): StrategicRuntimeSchedule {
  return Object.freeze({
    enabled: true,
    runImmediatelyWhenNoPreviousAttempt: true,
    minimumIntervalMs: 10 * 60 * 1000,
    failureRetryDelayMs: 2 * 60 * 1000,
    maximumInputAgeMs: 30_000,
    maximumReusableResultAgeMs: 10 * 60 * 1000,
    explanation: "Run advisory strategic evaluation at most once every 10 minutes; retry failures after 2 minutes.",
  });
}

export function createDefaultStrategicRuntimeConfiguration(
  overrides: Partial<StrategicRuntimeConfiguration> = {}
): StrategicRuntimeConfiguration {
  return Object.freeze({
    goal: "complete-bitnode",
    schedule: overrides.schedule ?? createDefaultStrategicRuntimeSchedule(),
    financialReserve: 0,
    horizonSeconds: 3_600,
    ...overrides,
  });
}

export function strategicRuntimeIssue(
  code: string,
  message: string,
  subject?: string
): StrategicRuntimeIssue {
  return Object.freeze({ code, message, subject });
}
