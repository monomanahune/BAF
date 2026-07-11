import type {
  StrategicDomain,
  StrategicEvaluationContext,
  StrategicGoal,
  StrategicObjective,
} from "./strategic-decision";
import type { StrategicAdvisoryCycleResult } from "./strategic-advisory-cycle";

export type StrategicExecutionApprovalStatus = "approved" | "rejected";

export interface StrategicExecutionApproval {
  readonly id: string;
  readonly status: StrategicExecutionApprovalStatus;
  readonly advisoryCycleId: string;
  readonly decisionCycleId: string;
  readonly decisionId: string;
  readonly opportunityId: string;
  readonly domain: StrategicDomain;
  readonly source: string;
  readonly approvedAt: number;
  readonly expiresAt?: number;
  readonly reason: string;
}

export interface StrategicExecutionGatewayOptions {
  readonly advisoryCycleId: string;
  readonly evaluatedAt: number;
  readonly maxApprovalAgeMs?: number;
}

export interface StrategicExecutionHandoff {
  readonly id: string;
  readonly approvalId: string;
  readonly advisoryCycleId: string;
  readonly decisionCycleId: string;
  readonly decisionId: string;
  readonly opportunityId: string;
  readonly domain: StrategicDomain;
  readonly goal: StrategicGoal;
  readonly objective: StrategicObjective;
  readonly approvedAt: number;
  readonly createdAt: number;
  readonly approvalSource: string;
  readonly explanation: string;
}

export type StrategicExecutionHandoffStatus =
  | "approved"
  | "not-approved"
  | "not-ready"
  | "stale"
  | "invalid"
  | "handoff-failed";

export interface StrategicExecutionGatewayIssue {
  readonly field: string;
  readonly message: string;
}

export interface StrategicExecutionHandoffResult {
  readonly status: StrategicExecutionHandoffStatus;
  readonly advisoryCycleId: string;
  readonly handoff: StrategicExecutionHandoff | null;
  readonly validationErrors: readonly StrategicExecutionGatewayIssue[];
  readonly staleReasons: readonly StrategicExecutionGatewayIssue[];
  readonly readinessReasons: readonly StrategicExecutionGatewayIssue[];
  readonly approvalReasons: readonly StrategicExecutionGatewayIssue[];
  readonly errors: readonly StrategicExecutionGatewayIssue[];
  readonly explanation: string;
}

export class StrategicExecutionGateway<
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> {
  createHandoff(
    advisoryResult: StrategicAdvisoryCycleResult<TContext>,
    approval: StrategicExecutionApproval | null | undefined,
    options: Readonly<StrategicExecutionGatewayOptions>
  ): StrategicExecutionHandoffResult {
    const structural = [
      ...validateStructure(advisoryResult, options),
      ...validateApprovalStructure(advisoryResult, approval, options),
    ];
    const stale = validateStaleness(approval, options, structural.length > 0);
    const readiness = validateReadiness(advisoryResult);
    const approvalIssues = validateApprovalStatus(approval);

    if (structural.length > 0) {
      return result({
        status: "invalid",
        advisoryCycleId: options.advisoryCycleId,
        validationErrors: structural,
        staleReasons: stale,
        readinessReasons: readiness,
        approvalReasons: approvalIssues,
        errors: [],
        explanation: `Strategic execution gateway input is invalid: ${joinMessages(structural)}`,
      });
    }

    if (stale.length > 0) {
      return result({
        status: "stale",
        advisoryCycleId: options.advisoryCycleId,
        validationErrors: [],
        staleReasons: stale,
        readinessReasons: readiness,
        approvalReasons: approvalIssues,
        errors: [],
        explanation: `Strategic execution approval is stale: ${joinMessages(stale)}`,
      });
    }

    if (readiness.length > 0) {
      return result({
        status: "not-ready",
        advisoryCycleId: options.advisoryCycleId,
        validationErrors: [],
        staleReasons: [],
        readinessReasons: readiness,
        approvalReasons: approvalIssues,
        errors: [],
        explanation: `Strategic advisory cycle is not ready for handoff: ${joinMessages(readiness)}`,
      });
    }

    if (approvalIssues.length > 0 || !approval) {
      const reasons = approvalIssues.length > 0
        ? approvalIssues
        : [{ field: "approval", message: "No explicit strategic execution approval was supplied." }];

      return result({
        status: "not-approved",
        advisoryCycleId: options.advisoryCycleId,
        validationErrors: [],
        staleReasons: [],
        readinessReasons: [],
        approvalReasons: reasons,
        errors: [],
        explanation: `Strategic execution was not approved: ${joinMessages(reasons)}`,
      });
    }

    try {
      return result({
        status: "approved",
        advisoryCycleId: options.advisoryCycleId,
        handoff: createHandoff(advisoryResult, approval, options),
        validationErrors: [],
        staleReasons: [],
        readinessReasons: [],
        approvalReasons: [],
        errors: [],
        explanation: "Strategic execution handoff was approved and created.",
      });
    } catch (error) {
      const message = formatError(error);

      return result({
        status: "handoff-failed",
        advisoryCycleId: options.advisoryCycleId,
        validationErrors: [],
        staleReasons: [],
        readinessReasons: [],
        approvalReasons: [],
        errors: [{ field: "handoff", message }],
        explanation: `Strategic execution handoff failed after validation: ${message}`,
      });
    }
  }
}

interface ResultInput {
  readonly status: StrategicExecutionHandoffStatus;
  readonly advisoryCycleId: string;
  readonly handoff?: StrategicExecutionHandoff | null;
  readonly validationErrors: readonly StrategicExecutionGatewayIssue[];
  readonly staleReasons: readonly StrategicExecutionGatewayIssue[];
  readonly readinessReasons: readonly StrategicExecutionGatewayIssue[];
  readonly approvalReasons: readonly StrategicExecutionGatewayIssue[];
  readonly errors: readonly StrategicExecutionGatewayIssue[];
  readonly explanation: string;
}

function validateStructure<TContext extends StrategicEvaluationContext>(
  advisoryResult: StrategicAdvisoryCycleResult<TContext>,
  options: Readonly<StrategicExecutionGatewayOptions>
): StrategicExecutionGatewayIssue[] {
  const issues: StrategicExecutionGatewayIssue[] = [];
  const decisionResult = advisoryResult.decisionResult;
  const selectedDecision = decisionResult?.selectedDecision ?? null;
  const opportunity = selectedDecision?.sourceOpportunity ?? null;
  const objectiveContext = advisoryResult.objectiveResult?.resolvedContext ?? null;

  if (!options.advisoryCycleId) {
    issues.push({ field: "options.advisoryCycleId", message: "Advisory cycle id is required." });
  }

  if (!isValidTimestamp(options.evaluatedAt)) {
    issues.push({ field: "options.evaluatedAt", message: "Gateway evaluation timestamp is invalid." });
  }

  if (
    options.maxApprovalAgeMs !== undefined &&
    (!Number.isFinite(options.maxApprovalAgeMs) || options.maxApprovalAgeMs < 0)
  ) {
    issues.push({ field: "options.maxApprovalAgeMs", message: "Maximum approval age must be a non-negative finite number." });
  }

  if (!decisionResult) {
    issues.push({ field: "advisoryResult.decisionResult", message: "Advisory result has no decision cycle result." });
    return issues;
  }

  if (decisionResult.status !== "selected") {
    issues.push({ field: "decisionResult.status", message: `Decision cycle status must be selected, got ${decisionResult.status}.` });
  }

  if (!selectedDecision) {
    issues.push({ field: "decisionResult.selectedDecision", message: "Decision cycle has no selected decision." });
    return issues;
  }

  if (decisionResult.executableOpportunityCount !== 1) {
    issues.push({ field: "decisionResult.executableOpportunityCount", message: "Decision cycle must contain exactly one executable selected opportunity." });
  }

  if (selectedDecision.cycleId !== decisionResult.cycleId) {
    issues.push({ field: "selectedDecision.cycleId", message: "Selected decision cycle id does not match decision result cycle id." });
  }

  if (!opportunity) {
    issues.push({ field: "selectedDecision.sourceOpportunity", message: "Selected decision has no source opportunity." });
    return issues;
  }

  if (selectedDecision.opportunityId !== opportunity.id) {
    issues.push({ field: "selectedDecision.opportunityId", message: "Selected decision opportunity id does not match source opportunity id." });
  }

  if (selectedDecision.domain !== opportunity.domain) {
    issues.push({ field: "selectedDecision.domain", message: "Selected decision domain does not match source opportunity domain." });
  }

  if (decisionResult.context.strategicGoal !== advisoryResult.goal) {
    issues.push({ field: "decisionResult.context.strategicGoal", message: "Decision context strategic goal does not match advisory goal." });
  }

  if (!decisionResult.context.activeObjective) {
    issues.push({ field: "decisionResult.context.activeObjective", message: "Decision context has no active strategic objective." });
  }

  if (!objectiveContext) {
    issues.push({ field: "objectiveResult.resolvedContext", message: "Advisory result has no resolved objective context." });
  } else {
    if (objectiveContext.strategicGoal !== advisoryResult.goal) {
      issues.push({ field: "objectiveResult.resolvedContext.strategicGoal", message: "Resolved objective context goal does not match advisory goal." });
    }

    if (decisionResult.context.activeObjective !== objectiveContext.activeObjective) {
      issues.push({ field: "decisionResult.context.activeObjective", message: "Decision context objective does not match resolved objective context." });
    }
  }

  if (
    opportunity.objectives &&
    decisionResult.context.activeObjective &&
    !opportunity.objectives.includes(decisionResult.context.activeObjective)
  ) {
    issues.push({ field: "sourceOpportunity.objectives", message: "Source opportunity does not declare the active objective." });
  }

  return issues;
}

function validateReadiness<TContext extends StrategicEvaluationContext>(
  advisoryResult: StrategicAdvisoryCycleResult<TContext>
): StrategicExecutionGatewayIssue[] {
  const issues: StrategicExecutionGatewayIssue[] = [];

  if (advisoryResult.status !== "ready") {
    issues.push({ field: "advisoryResult.status", message: `Advisory cycle status must be ready, got ${advisoryResult.status}.` });
  }

  if (!advisoryResult.readinessResult) {
    issues.push({ field: "advisoryResult.readinessResult", message: "Advisory result has no readiness result." });
  } else if (advisoryResult.readinessResult.status !== "ready") {
    issues.push({ field: "readinessResult.status", message: `Readiness status must be ready, got ${advisoryResult.readinessResult.status}.` });
  }

  return issues;
}

function validateStaleness(
  approval: StrategicExecutionApproval | null | undefined,
  options: Readonly<StrategicExecutionGatewayOptions>,
  skipApprovalTimestamps: boolean
): StrategicExecutionGatewayIssue[] {
  const issues: StrategicExecutionGatewayIssue[] = [];

  if (!approval || skipApprovalTimestamps || !isValidTimestamp(options.evaluatedAt)) {
    return issues;
  }

  if (approval.expiresAt !== undefined && approval.expiresAt < options.evaluatedAt) {
    issues.push({ field: "approval.expiresAt", message: "Approval has expired." });
  }

  if (
    options.maxApprovalAgeMs !== undefined &&
    options.evaluatedAt - approval.approvedAt > options.maxApprovalAgeMs
  ) {
    issues.push({ field: "approval.approvedAt", message: "Approval exceeds maximum allowed age." });
  }

  return issues;
}

function validateApprovalStructure<TContext extends StrategicEvaluationContext>(
  advisoryResult: StrategicAdvisoryCycleResult<TContext>,
  approval: StrategicExecutionApproval | null | undefined,
  options: Readonly<StrategicExecutionGatewayOptions>
): StrategicExecutionGatewayIssue[] {
  const issues: StrategicExecutionGatewayIssue[] = [];
  const decisionResult = advisoryResult.decisionResult;
  const selectedDecision = decisionResult?.selectedDecision ?? null;
  const opportunity = selectedDecision?.sourceOpportunity ?? null;

  if (!approval) {
    return issues;
  }

  if (!approval.id) {
    issues.push({ field: "approval.id", message: "Approval id is required." });
  }

  if (!approval.source) {
    issues.push({ field: "approval.source", message: "Approval source is required." });
  }

  if (!approval.reason) {
    issues.push({ field: "approval.reason", message: "Approval reason is required." });
  }

  if (!isValidTimestamp(approval.approvedAt)) {
    issues.push({ field: "approval.approvedAt", message: "Approval timestamp is invalid." });
  }

  if (approval.expiresAt !== undefined && !isValidTimestamp(approval.expiresAt)) {
    issues.push({ field: "approval.expiresAt", message: "Approval expiration timestamp is invalid." });
  }

  if (
    isValidTimestamp(approval.approvedAt) &&
    isValidTimestamp(options.evaluatedAt) &&
    approval.approvedAt > options.evaluatedAt
  ) {
    issues.push({ field: "approval.approvedAt", message: "Approval timestamp cannot be in the future." });
  }

  if (
    approval.expiresAt !== undefined &&
    isValidTimestamp(approval.expiresAt) &&
    isValidTimestamp(approval.approvedAt) &&
    approval.expiresAt < approval.approvedAt
  ) {
    issues.push({ field: "approval.expiresAt", message: "Approval expiration cannot be earlier than approval timestamp." });
  }

  if (approval.advisoryCycleId !== options.advisoryCycleId) {
    issues.push({ field: "approval.advisoryCycleId", message: "Approval advisory cycle id does not match gateway options." });
  }

  if (decisionResult && approval.decisionCycleId !== decisionResult.cycleId) {
    issues.push({ field: "approval.decisionCycleId", message: "Approval decision cycle id does not match selected decision cycle." });
  }

  if (selectedDecision && approval.decisionId !== selectedDecision.id) {
    issues.push({ field: "approval.decisionId", message: "Approval decision id does not match selected decision." });
  }

  if (opportunity && approval.opportunityId !== opportunity.id) {
    issues.push({ field: "approval.opportunityId", message: "Approval opportunity id does not match selected opportunity." });
  }

  if (opportunity && approval.domain !== opportunity.domain) {
    issues.push({ field: "approval.domain", message: "Approval domain does not match selected opportunity domain." });
  }

  return issues;
}

function validateApprovalStatus(
  approval: StrategicExecutionApproval | null | undefined
): StrategicExecutionGatewayIssue[] {
  const issues: StrategicExecutionGatewayIssue[] = [];

  if (!approval) {
    return issues;
  }

  if (approval.status !== "approved" && approval.status !== "rejected") {
    issues.push({ field: "approval.status", message: "Approval status must be approved or rejected." });
  }

  if (approval.status === "rejected") {
    issues.push({ field: "approval.status", message: "Approval was explicitly rejected." });
  }

  return issues;
}

function createHandoff<TContext extends StrategicEvaluationContext>(
  advisoryResult: StrategicAdvisoryCycleResult<TContext>,
  approval: StrategicExecutionApproval,
  options: Readonly<StrategicExecutionGatewayOptions>
): StrategicExecutionHandoff {
  const decisionResult = advisoryResult.decisionResult;
  const selectedDecision = decisionResult?.selectedDecision;
  const activeObjective = decisionResult?.context.activeObjective;

  if (!decisionResult || !selectedDecision || !activeObjective) {
    throw new Error("Validated handoff is missing selected decision context.");
  }

  return Object.freeze({
    id: [
      "handoff",
      sanitize(options.advisoryCycleId),
      sanitize(selectedDecision.id),
      sanitize(approval.id),
    ].join(":"),
    approvalId: approval.id,
    advisoryCycleId: options.advisoryCycleId,
    decisionCycleId: decisionResult.cycleId,
    decisionId: selectedDecision.id,
    opportunityId: selectedDecision.opportunityId,
    domain: selectedDecision.domain,
    goal: advisoryResult.goal,
    objective: activeObjective,
    approvedAt: approval.approvedAt,
    createdAt: options.evaluatedAt,
    approvalSource: approval.source,
    explanation: `Approved handoff for ${selectedDecision.domain}:${selectedDecision.opportunityId}. ${approval.reason}`,
  });
}

function result(input: ResultInput): StrategicExecutionHandoffResult {
  return Object.freeze({
    status: input.status,
    advisoryCycleId: input.advisoryCycleId,
    handoff: input.handoff ?? null,
    validationErrors: Object.freeze([...input.validationErrors]),
    staleReasons: Object.freeze([...input.staleReasons]),
    readinessReasons: Object.freeze([...input.readinessReasons]),
    approvalReasons: Object.freeze([...input.approvalReasons]),
    errors: Object.freeze([...input.errors]),
    explanation: input.explanation,
  });
}

function isValidTimestamp(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function joinMessages(issues: readonly StrategicExecutionGatewayIssue[]): string {
  return issues.map((issue) => issue.message).join(" ");
}

function sanitize(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-|-$/g, "") || "none";
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
