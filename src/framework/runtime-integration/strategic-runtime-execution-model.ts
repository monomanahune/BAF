import type {
  PurchasedServerExecutionOptions,
  PurchasedServerExecutionResult,
} from "../infrastructure/purchased-server-executor";
import type { StrategicExecutionHandoffResult } from "../strategy/strategic-execution-gateway";
import type { StrategicExecutionResult } from "../strategy/strategic-execution-result";
import type { StrategicRuntimeIssue } from "./strategic-runtime-model";
import type { StrategicRuntimeApprovalDecision } from "./strategic-runtime-approval-model";

export type StrategicRuntimeExecutionStatus =
  | "not-applicable"
  | "not-approved"
  | "handoff-rejected"
  | "dry-run"
  | "completed"
  | "partially-completed"
  | "failed"
  | "stale"
  | "invalid";

export interface StrategicRuntimeExecutionAttempt {
  readonly id: string;
  readonly sourceRuntimeCycleId: string;
  readonly readinessRecordId: string;
  readonly approvalDecisionId: string;
  readonly handoffId: string;
  readonly domain: "infrastructure";
  readonly dryRun: boolean;
  readonly executionOptions: PurchasedServerExecutionOptions;
  readonly attemptedAt: number;
  readonly explanation: string;
}

export interface StrategicRuntimeExecutionRecord {
  readonly id: string;
  readonly sourceRuntimeCycleId: string;
  readonly readinessRecordId: string;
  readonly advisoryCycleId: string | null;
  readonly decisionCycleId: string | null;
  readonly decisionId: string | null;
  readonly opportunityId: string | null;
  readonly domain: string | null;
  readonly attemptedAt: number;
  readonly completedAt: number;
  readonly durationMs: number;
  readonly approvalDecision: StrategicRuntimeApprovalDecision;
  readonly gatewayResult: StrategicExecutionHandoffResult | null;
  readonly executionAttempt: StrategicRuntimeExecutionAttempt | null;
  readonly executionResult: StrategicExecutionResult<PurchasedServerExecutionResult> | null;
  readonly status: StrategicRuntimeExecutionStatus;
  readonly warnings: readonly StrategicRuntimeIssue[];
  readonly errors: readonly StrategicRuntimeIssue[];
  readonly explanation: string;
}

export interface StrategicRuntimeExecutionOptions {
  readonly requestLiveExecution: boolean;
  readonly hostnamePrefix: string;
  readonly abortOnFirstFailure: boolean;
  readonly maxHandoffAgeMs?: number;
  readonly executorId?: string;
}

export function createDefaultStrategicRuntimeExecutionOptions(
  overrides: Partial<StrategicRuntimeExecutionOptions> = {}
): StrategicRuntimeExecutionOptions {
  return Object.freeze({
    requestLiveExecution: false,
    hostnamePrefix: "baf-strategy",
    abortOnFirstFailure: true,
    maxHandoffAgeMs: undefined,
    executorId: "purchased-server-executor",
    ...overrides,
  });
}
