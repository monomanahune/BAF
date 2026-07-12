import type {
  StrategicDomain,
  StrategicGoal,
  StrategicObjective,
} from "./strategic-decision";

export type StrategicExecutionStatus =
  | "completed"
  | "partially-completed"
  | "failed"
  | "cancelled"
  | "stale"
  | "invalid"
  | "dry-run";

export interface StrategicExecutionIssue {
  readonly field: string;
  readonly message: string;
}

export interface StrategicExecutionResult<TDomainResult> {
  readonly executionId: string;
  readonly status: StrategicExecutionStatus;
  readonly executedAt: number;
  readonly advisoryCycleId: string;
  readonly approvalId: string;
  readonly handoffId: string;
  readonly decisionId: string;
  readonly opportunityId: string;
  readonly strategicDomain: StrategicDomain;
  readonly strategicGoal: StrategicGoal;
  readonly strategicObjective: StrategicObjective;
  readonly executorId: string;
  readonly dryRun: boolean;
  readonly warnings: readonly string[];
  readonly errors: readonly StrategicExecutionIssue[];
  readonly retryRecommendation: string | null;
  readonly explanation: string;
  readonly domainResult: TDomainResult | null;
}
