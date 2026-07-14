import type { StrategicDomain } from "../strategy/strategic-decision";
import type { StrategicExecutionApproval } from "../strategy/strategic-execution-gateway";
import type { StrategicRuntimeIssue } from "./strategic-runtime-model";

export type StrategicRuntimeOpportunityKind = "purchased-servers" | (string & {});

export interface StrategicRuntimeApprovalPolicy {
  readonly policyId: string;
  readonly policyVersion: string;
  readonly enabled: boolean;
  readonly allowedDomain: StrategicDomain;
  readonly allowedOpportunityKinds: readonly StrategicRuntimeOpportunityKind[];
  readonly dryRunOnly: boolean;
  readonly liveExecutionEnabled: boolean;
  readonly maximumAbsoluteCost: number;
  readonly maximumSpendableBudgetRatio: number;
  readonly minimumRemainingReserve: number;
  readonly minimumNetRamGain?: number;
  readonly executionCooldownMs: number;
  readonly maximumReadinessAgeMs: number;
  readonly approvalLifetimeMs: number;
  readonly maximumAttemptsPerDecision: number;
  readonly explanation: string;
}

export type StrategicRuntimeApprovalDecisionStatus =
  | "approved"
  | "rejected"
  | "not-applicable"
  | "disabled"
  | "stale"
  | "invalid"
  | "failed";

export type StrategicRuntimeSafeguardStatus =
  | "passed"
  | "failed"
  | "not-applicable"
  | "unknown";

export interface StrategicRuntimeApprovalSafeguard {
  readonly id: string;
  readonly status: StrategicRuntimeSafeguardStatus;
  readonly actual: string | number | boolean | null;
  readonly limit: string | number | boolean | null;
  readonly explanation: string;
}

export interface StrategicRuntimeApprovalDecision {
  readonly id: string;
  readonly status: StrategicRuntimeApprovalDecisionStatus;
  readonly policyId: string;
  readonly policyVersion: string;
  readonly sourceRuntimeCycleId: string;
  readonly readinessRecordId: string;
  readonly advisoryCycleId: string | null;
  readonly decisionCycleId: string | null;
  readonly decisionId: string | null;
  readonly opportunityId: string | null;
  readonly domain: StrategicDomain | string | null;
  readonly opportunityKind: StrategicRuntimeOpportunityKind | null;
  readonly dryRun: boolean;
  readonly evaluatedAt: number;
  readonly approval: StrategicExecutionApproval | null;
  readonly safeguards: readonly StrategicRuntimeApprovalSafeguard[];
  readonly reasons: readonly string[];
  readonly warnings: readonly StrategicRuntimeIssue[];
  readonly errors: readonly StrategicRuntimeIssue[];
  readonly explanation: string;
}

export function createDefaultStrategicRuntimeApprovalPolicy(
  overrides: Partial<StrategicRuntimeApprovalPolicy> = {}
): StrategicRuntimeApprovalPolicy {
  const allowedOpportunityKinds = Object.freeze([
    ...(overrides.allowedOpportunityKinds ?? ["purchased-servers"]),
  ]);

  return Object.freeze({
    policyId: "default-infrastructure-runtime-approval",
    policyVersion: "1",
    enabled: true,
    allowedDomain: "infrastructure",
    dryRunOnly: true,
    liveExecutionEnabled: false,
    maximumAbsoluteCost: Number.POSITIVE_INFINITY,
    maximumSpendableBudgetRatio: 1,
    minimumRemainingReserve: 0,
    minimumNetRamGain: undefined,
    executionCooldownMs: 10 * 60 * 1000,
    maximumReadinessAgeMs: 30_000,
    approvalLifetimeMs: 30_000,
    maximumAttemptsPerDecision: 1,
    explanation: "Infrastructure strategic execution is policy-approved in dry-run mode by default.",
    ...overrides,
    allowedOpportunityKinds,
  });
}
