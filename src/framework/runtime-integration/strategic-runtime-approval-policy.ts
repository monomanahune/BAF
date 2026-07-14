import type { InfrastructureStrategicOpportunity } from "../infrastructure/infrastructure-strategic-opportunity-evaluator";
import type { StrategicDecision } from "../strategy/strategic-decision";
import type { StrategicExecutionApproval } from "../strategy/strategic-execution-gateway";
import type { StrategicRuntimeExecutionRecord } from "./strategic-runtime-execution-model";
import type { StrategicRuntimeHistorySnapshot } from "./strategic-runtime-history-model";
import type { StrategicRuntimeCycleRecord, StrategicRuntimeIssue } from "./strategic-runtime-model";
import { strategicRuntimeIssue } from "./strategic-runtime-model";
import type {
  StrategicRuntimeApprovalDecision,
  StrategicRuntimeApprovalPolicy,
  StrategicRuntimeApprovalSafeguard,
  StrategicRuntimeOpportunityKind,
} from "./strategic-runtime-approval-model";
import type { StrategicRuntimeReadinessRecord } from "./strategic-runtime-readiness-model";

export interface StrategicRuntimeApprovalEvaluationInput {
  readonly runtimeRecord: StrategicRuntimeCycleRecord;
  readonly readinessRecord: StrategicRuntimeReadinessRecord;
  readonly policy: StrategicRuntimeApprovalPolicy;
  readonly history?: StrategicRuntimeHistorySnapshot | null;
  readonly evaluatedAt: number;
  readonly requestLiveExecution?: boolean;
}

export class StrategicRuntimeApprovalPolicyEvaluator {
  evaluate(input: StrategicRuntimeApprovalEvaluationInput): StrategicRuntimeApprovalDecision {
    const safeguards: StrategicRuntimeApprovalSafeguard[] = [];
    const reasons: string[] = [];
    const warnings: StrategicRuntimeIssue[] = [];
    const errors: StrategicRuntimeIssue[] = [];
    const policyErrors = validatePolicy(input.policy);
    const decision = input.readinessRecord.selectedDecision;
    const opportunity = decision?.sourceOpportunity ?? null;
    const kind = getOpportunityKind(opportunity);
    const dryRun = !input.requestLiveExecution;

    if (policyErrors.length > 0) {
      return decisionResult(input, {
        status: "invalid",
        decision,
        kind,
        dryRun,
        safeguards,
        reasons: ["Approval policy is invalid."],
        warnings,
        errors: policyErrors,
        approval: null,
        explanation: `Runtime approval policy is invalid: ${policyErrors[0]?.message ?? "unknown error"}`,
      });
    }

    if (!input.policy.enabled) {
      return decisionResult(input, {
        status: "disabled",
        decision,
        kind,
        dryRun,
        safeguards,
        reasons: ["Runtime approval policy is disabled."],
        warnings,
        errors,
        approval: null,
        explanation: "Runtime approval policy is disabled.",
      });
    }

    if (!decision || !input.runtimeRecord.advisoryResult?.decisionResult) {
      return decisionResult(input, {
        status: "not-applicable",
        decision,
        kind,
        dryRun,
        safeguards,
        reasons: ["No selected decision is available for approval."],
        warnings,
        errors,
        approval: null,
        explanation: "Runtime approval is not applicable without one selected decision.",
      });
    }

    const traceErrors = validateTraceability(input, decision);
    if (traceErrors.length > 0) {
      return decisionResult(input, {
        status: "invalid",
        decision,
        kind,
        dryRun,
        safeguards,
        reasons: ["Runtime readiness traceability is invalid."],
        warnings,
        errors: traceErrors,
        approval: null,
        explanation: `Runtime approval input is invalid: ${traceErrors[0]?.message ?? "unknown error"}`,
      });
    }

    if (input.readinessRecord.status !== "evaluated-ready") {
      return decisionResult(input, {
        status: "not-applicable",
        decision,
        kind,
        dryRun,
        safeguards,
        reasons: [`Readiness status is ${input.readinessRecord.status}, not evaluated-ready.`],
        warnings,
        errors,
        approval: null,
        explanation: "Runtime approval is not applicable because readiness is not exactly evaluated-ready.",
      });
    }

    if (input.readinessRecord.readinessResult?.status !== "ready") {
      return decisionResult(input, {
        status: "invalid",
        decision,
        kind,
        dryRun,
        safeguards,
        reasons: ["Runtime readiness summary and nested readiness result disagree."],
        warnings,
        errors: [strategicRuntimeIssue("readiness-summary-mismatch", "Readiness record is evaluated-ready but nested readiness is not ready.")],
        approval: null,
        explanation: "Runtime approval input is invalid because readiness summary and nested result disagree.",
      });
    }

    if (decision.domain !== input.policy.allowedDomain) {
      return decisionResult(input, {
        status: "not-applicable",
        decision,
        kind,
        dryRun,
        safeguards,
        reasons: [`Domain ${decision.domain} is not supported by policy ${input.policy.policyId}.`],
        warnings,
        errors,
        approval: null,
        explanation: "Runtime approval is not applicable for this strategic domain.",
      });
    }

    if (!kind || !input.policy.allowedOpportunityKinds.includes(kind)) {
      return decisionResult(input, {
        status: "rejected",
        decision,
        kind,
        dryRun,
        safeguards,
        reasons: [`Opportunity kind ${kind ?? "unknown"} is not allowed.`],
        warnings,
        errors,
        approval: null,
        explanation: "Runtime approval rejected unsupported opportunity kind.",
      });
    }

    if (input.requestLiveExecution && (input.policy.dryRunOnly || !input.policy.liveExecutionEnabled)) {
      return decisionResult(input, {
        status: "rejected",
        decision,
        kind,
        dryRun: true,
        safeguards,
        reasons: ["Live execution was requested but the policy only permits dry-run execution."],
        warnings,
        errors,
        approval: null,
        explanation: "Runtime approval rejected live execution because live mode is not explicitly enabled by policy.",
      });
    }

    const readinessAgeMs = Math.max(0, input.evaluatedAt - input.readinessRecord.completedAt);
    safeguards.push(safeguard(
      "readiness-age",
      readinessAgeMs <= input.policy.maximumReadinessAgeMs,
      readinessAgeMs,
      input.policy.maximumReadinessAgeMs,
      "Readiness age must remain within policy freshness."
    ));

    if (readinessAgeMs > input.policy.maximumReadinessAgeMs) {
      return decisionResult(input, {
        status: "stale",
        decision,
        kind,
        dryRun,
        safeguards,
        reasons: [`Readiness age ${readinessAgeMs}ms exceeds ${input.policy.maximumReadinessAgeMs}ms.`],
        warnings,
        errors,
        approval: null,
        explanation: "Runtime approval rejected stale readiness.",
      });
    }

    const readiness = input.readinessRecord.readinessResult;
    const snapshot = input.readinessRecord.assemblyResult?.snapshot ?? null;
    const reserve = snapshot?.financialReserve ?? null;
    const spendableBudget = readiness.spendableBudget;
    const requiredCost = readiness.requiredCost ?? decision.cost;
    const costLimit = input.policy.maximumAbsoluteCost;
    const ratioLimit = spendableBudget * input.policy.maximumSpendableBudgetRatio;

    safeguards.push(safeguard("absolute-cost", requiredCost <= costLimit, requiredCost, costLimit, "Decision cost must not exceed absolute policy limit."));
    safeguards.push(safeguard("spendable-ratio", requiredCost <= ratioLimit, requiredCost, ratioLimit, "Decision cost must fit the allowed spendable-budget ratio."));

    if (requiredCost > costLimit) {
      reasons.push(`Decision cost ${requiredCost} exceeds maximum absolute cost ${costLimit}.`);
    }

    if (requiredCost > ratioLimit) {
      reasons.push(`Decision cost ${requiredCost} exceeds spendable-budget ratio limit ${ratioLimit}.`);
    }

    if (reserve === null) {
      reasons.push("Financial reserve is unavailable in readiness snapshot.");
      safeguards.push(safeguard("reserve-present", false, "unknown", "known", "Readiness must expose the financial reserve."));
    } else {
      safeguards.push(safeguard("minimum-reserve", reserve >= input.policy.minimumRemainingReserve, reserve, input.policy.minimumRemainingReserve, "Readiness reserve must satisfy the policy minimum."));
      if (reserve < input.policy.minimumRemainingReserve) {
        reasons.push(`Financial reserve ${reserve} is below policy minimum ${input.policy.minimumRemainingReserve}.`);
      }
    }

    const infrastructureOpportunity = opportunity as Partial<InfrastructureStrategicOpportunity> | null;
    if (infrastructureOpportunity?.reserveRequired !== undefined && reserve !== null && infrastructureOpportunity.reserveRequired !== reserve) {
      return decisionResult(input, {
        status: "invalid",
        decision,
        kind,
        dryRun,
        safeguards,
        reasons: ["Infrastructure opportunity reserve does not match readiness reserve."],
        warnings,
        errors: [strategicRuntimeIssue("reserve-mismatch", "Infrastructure opportunity reserveRequired differs from readiness snapshot financialReserve.")],
        approval: null,
        explanation: "Runtime approval input is invalid because reserve facts disagree.",
      });
    }

    if (input.policy.minimumNetRamGain !== undefined) {
      const ramGain = decision.impact.ramGain ?? infrastructureOpportunity?.netRamGain ?? null;
      safeguards.push(safeguard("minimum-net-ram-gain", ramGain !== null && ramGain >= input.policy.minimumNetRamGain, ramGain ?? "unknown", input.policy.minimumNetRamGain, "Infrastructure RAM gain must satisfy the policy minimum."));
      if (ramGain === null || ramGain < input.policy.minimumNetRamGain) {
        reasons.push("Required measurable Infrastructure RAM gain is missing or below policy minimum.");
      }
    }

    const attemptFacts = extractAttemptFacts(input.history, decision.id, decision.opportunityId);
    safeguards.push(safeguard("maximum-attempts", dryRun || attemptFacts.liveAttempts < input.policy.maximumAttemptsPerDecision, attemptFacts.liveAttempts, input.policy.maximumAttemptsPerDecision, "Live attempts for this decision/opportunity must remain below policy maximum."));
    if (!dryRun && attemptFacts.liveAttempts >= input.policy.maximumAttemptsPerDecision) {
      reasons.push(`Maximum live attempts reached for ${decision.id}/${decision.opportunityId}.`);
    }

    const cooldownRemaining = attemptFacts.latestCooldownAt === null
      ? 0
      : Math.max(0, attemptFacts.latestCooldownAt + input.policy.executionCooldownMs - input.evaluatedAt);
    safeguards.push(safeguard("cooldown", dryRun || cooldownRemaining === 0, cooldownRemaining, 0, "Live execution cooldown must be elapsed."));
    if (!dryRun && cooldownRemaining > 0) {
      reasons.push(`Execution cooldown is active for ${cooldownRemaining}ms.`);
    }

    if (reasons.length > 0) {
      return decisionResult(input, {
        status: "rejected",
        decision,
        kind,
        dryRun,
        safeguards,
        reasons,
        warnings,
        errors,
        approval: null,
        explanation: `Runtime approval rejected: ${reasons.join(" ")}`,
      });
    }

    const approval = createApproval(input, decision);

    return decisionResult(input, {
      status: "approved",
      decision,
      kind,
      dryRun,
      safeguards,
      reasons: ["All runtime approval safeguards passed."],
      warnings,
      errors,
      approval,
      explanation: dryRun
        ? "Runtime approval granted for Infrastructure dry-run execution."
        : "Runtime approval granted for explicit live Infrastructure execution.",
    });
  }
}

interface DecisionInput {
  readonly status: StrategicRuntimeApprovalDecision["status"];
  readonly decision: StrategicDecision | null;
  readonly kind: StrategicRuntimeOpportunityKind | null;
  readonly dryRun: boolean;
  readonly safeguards: readonly StrategicRuntimeApprovalSafeguard[];
  readonly reasons: readonly string[];
  readonly warnings: readonly StrategicRuntimeIssue[];
  readonly errors: readonly StrategicRuntimeIssue[];
  readonly approval: StrategicExecutionApproval | null;
  readonly explanation: string;
}

function decisionResult(
  input: StrategicRuntimeApprovalEvaluationInput,
  decisionInput: DecisionInput
): StrategicRuntimeApprovalDecision {
  const decision = decisionInput.decision;

  return Object.freeze({
    id: [
      "strategic-runtime-approval",
      sanitize(input.policy.policyId),
      sanitize(input.policy.policyVersion),
      sanitize(input.runtimeRecord.id),
      sanitize(input.readinessRecord.id),
      input.evaluatedAt,
    ].join(":"),
    status: decisionInput.status,
    policyId: input.policy.policyId,
    policyVersion: input.policy.policyVersion,
    sourceRuntimeCycleId: input.runtimeRecord.id,
    readinessRecordId: input.readinessRecord.id,
    advisoryCycleId: input.readinessRecord.advisoryCycleId,
    decisionCycleId: input.readinessRecord.decisionCycleId,
    decisionId: decision?.id ?? input.readinessRecord.decisionId,
    opportunityId: decision?.opportunityId ?? input.readinessRecord.opportunityId,
    domain: decision?.domain ?? input.readinessRecord.domain,
    opportunityKind: decisionInput.kind,
    dryRun: decisionInput.dryRun,
    evaluatedAt: input.evaluatedAt,
    approval: decisionInput.approval,
    safeguards: Object.freeze([...decisionInput.safeguards]),
    reasons: Object.freeze([...decisionInput.reasons]),
    warnings: Object.freeze([...decisionInput.warnings]),
    errors: Object.freeze([...decisionInput.errors]),
    explanation: decisionInput.explanation,
  });
}

function validatePolicy(policy: StrategicRuntimeApprovalPolicy): StrategicRuntimeIssue[] {
  const errors: StrategicRuntimeIssue[] = [];

  if (!policy.policyId) errors.push(strategicRuntimeIssue("invalid-policy", "Policy id is required.", "policyId"));
  if (!policy.policyVersion) errors.push(strategicRuntimeIssue("invalid-policy", "Policy version is required.", "policyVersion"));
  if (!policy.allowedDomain) errors.push(strategicRuntimeIssue("invalid-policy", "Allowed domain is required.", "allowedDomain"));
  if (policy.allowedOpportunityKinds.length === 0) errors.push(strategicRuntimeIssue("invalid-policy", "At least one allowed opportunity kind is required.", "allowedOpportunityKinds"));
  if (!Number.isFinite(policy.maximumAbsoluteCost) && policy.maximumAbsoluteCost !== Number.POSITIVE_INFINITY) errors.push(strategicRuntimeIssue("invalid-policy", "Maximum absolute cost must be finite or Infinity.", "maximumAbsoluteCost"));
  if (policy.maximumAbsoluteCost < 0) errors.push(strategicRuntimeIssue("invalid-policy", "Maximum absolute cost cannot be negative.", "maximumAbsoluteCost"));
  if (!Number.isFinite(policy.maximumSpendableBudgetRatio) || policy.maximumSpendableBudgetRatio < 0 || policy.maximumSpendableBudgetRatio > 1) errors.push(strategicRuntimeIssue("invalid-policy", "Maximum spendable-budget ratio must be between 0 and 1.", "maximumSpendableBudgetRatio"));
  if (!Number.isFinite(policy.minimumRemainingReserve) || policy.minimumRemainingReserve < 0) errors.push(strategicRuntimeIssue("invalid-policy", "Minimum remaining reserve must be non-negative.", "minimumRemainingReserve"));
  if (policy.minimumNetRamGain !== undefined && (!Number.isFinite(policy.minimumNetRamGain) || policy.minimumNetRamGain < 0)) errors.push(strategicRuntimeIssue("invalid-policy", "Minimum net RAM gain must be non-negative.", "minimumNetRamGain"));
  if (!Number.isFinite(policy.executionCooldownMs) || policy.executionCooldownMs < 0) errors.push(strategicRuntimeIssue("invalid-policy", "Execution cooldown must be non-negative.", "executionCooldownMs"));
  if (!Number.isFinite(policy.maximumReadinessAgeMs) || policy.maximumReadinessAgeMs < 0) errors.push(strategicRuntimeIssue("invalid-policy", "Maximum readiness age must be non-negative.", "maximumReadinessAgeMs"));
  if (!Number.isFinite(policy.approvalLifetimeMs) || policy.approvalLifetimeMs < 0) errors.push(strategicRuntimeIssue("invalid-policy", "Approval lifetime must be non-negative.", "approvalLifetimeMs"));
  if (!Number.isInteger(policy.maximumAttemptsPerDecision) || policy.maximumAttemptsPerDecision < 1) errors.push(strategicRuntimeIssue("invalid-policy", "Maximum attempts per decision must be at least 1.", "maximumAttemptsPerDecision"));
  if (policy.dryRunOnly && policy.liveExecutionEnabled) errors.push(strategicRuntimeIssue("invalid-policy", "Policy cannot be dry-run-only and live-execution-enabled at the same time."));

  return errors;
}

function validateTraceability(
  input: StrategicRuntimeApprovalEvaluationInput,
  decision: StrategicDecision
): StrategicRuntimeIssue[] {
  const errors: StrategicRuntimeIssue[] = [];

  if (input.readinessRecord.sourceRuntimeCycleId !== input.runtimeRecord.id) {
    errors.push(strategicRuntimeIssue("traceability-mismatch", "Readiness record does not reference the supplied runtime cycle.", "sourceRuntimeCycleId"));
  }

  if (input.readinessRecord.decisionId !== decision.id) {
    errors.push(strategicRuntimeIssue("traceability-mismatch", "Readiness decision id does not match selected decision.", "decisionId"));
  }

  if (input.readinessRecord.opportunityId !== decision.opportunityId) {
    errors.push(strategicRuntimeIssue("traceability-mismatch", "Readiness opportunity id does not match selected decision.", "opportunityId"));
  }

  if (input.readinessRecord.domain !== decision.domain) {
    errors.push(strategicRuntimeIssue("traceability-mismatch", "Readiness domain does not match selected decision.", "domain"));
  }

  return errors;
}

function createApproval(
  input: StrategicRuntimeApprovalEvaluationInput,
  decision: StrategicDecision
): StrategicExecutionApproval {
  const advisoryCycleId = input.readinessRecord.advisoryCycleId ?? decision.cycleId;
  const id = [
    "runtime-approval",
    sanitize(input.policy.policyId),
    sanitize(input.policy.policyVersion),
    sanitize(advisoryCycleId),
    sanitize(decision.id),
    sanitize(decision.opportunityId),
    input.evaluatedAt,
  ].join(":");

  return Object.freeze({
    id,
    status: "approved",
    advisoryCycleId,
    decisionCycleId: decision.cycleId,
    decisionId: decision.id,
    opportunityId: decision.opportunityId,
    domain: decision.domain,
    source: `runtime-policy:${input.policy.policyId}:${input.policy.policyVersion}`,
    approvedAt: input.evaluatedAt,
    expiresAt: input.evaluatedAt + input.policy.approvalLifetimeMs,
    reason: `Approved by runtime policy ${input.policy.policyId} v${input.policy.policyVersion}.`,
  });
}

function getOpportunityKind(
  opportunity: StrategicDecision["sourceOpportunity"] | null
): StrategicRuntimeOpportunityKind | null {
  if (!opportunity) return null;
  if (opportunity.domain === "infrastructure" && "scope" in opportunity) {
    const scope = (opportunity as Partial<InfrastructureStrategicOpportunity>).scope;
    return scope ?? null;
  }
  return null;
}

function extractAttemptFacts(
  history: StrategicRuntimeHistorySnapshot | null | undefined,
  decisionId: string,
  opportunityId: string
): { readonly liveAttempts: number; readonly latestCooldownAt: number | null } {
  const records = history?.executionEntries
    .map((entry) => entry.record)
    .filter((record): record is StrategicRuntimeExecutionRecord =>
      record.decisionId === decisionId &&
      record.opportunityId === opportunityId &&
      record.executionAttempt !== null &&
      !record.executionAttempt.dryRun
    ) ?? [];
  const liveAttempts = records.filter((record) =>
    record.status === "completed" ||
    record.status === "partially-completed" ||
    record.status === "failed" ||
    record.status === "dry-run"
  ).length;
  const cooldownRecords = records.filter((record) =>
    record.status === "completed" || record.status === "partially-completed"
  );
  const latestCooldownAt = cooldownRecords.length === 0
    ? null
    : Math.max(...cooldownRecords.map((record) => record.completedAt));

  return { liveAttempts, latestCooldownAt };
}

function safeguard(
  id: string,
  passed: boolean,
  actual: string | number | boolean | null,
  limit: string | number | boolean | null,
  explanation: string
): StrategicRuntimeApprovalSafeguard {
  return Object.freeze({
    id,
    status: passed ? "passed" : "failed",
    actual,
    limit,
    explanation,
  });
}

function sanitize(value: string): string {
  return value.replace(/[^a-zA-Z0-9:_-]/g, "-").replace(/^-|-$/g, "") || "none";
}
