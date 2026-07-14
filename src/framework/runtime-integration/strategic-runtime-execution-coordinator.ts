import type {
  InfrastructureStrategicExecutionAdapter,
  PurchasedServerExecutor,
} from "../infrastructure/infrastructure-strategic-execution-adapter";
import type { InfrastructureStrategicOpportunity } from "../infrastructure/infrastructure-strategic-opportunity-evaluator";
import type { PurchasedServerExecutionOptions } from "../infrastructure/purchased-server-executor";
import type { PurchasedServerPlan } from "../infrastructure/purchased-server-planner";
import type { StrategicAdvisoryCycleResult } from "../strategy/strategic-advisory-cycle";
import type { StrategicEvaluationContext } from "../strategy/strategic-decision";
import { StrategicExecutionGateway } from "../strategy/strategic-execution-gateway";
import type { StrategicExecutionHandoffResult } from "../strategy/strategic-execution-gateway";
import type { StrategicRuntimeHistoryStore } from "./strategic-runtime-history-store";
import type { StrategicRuntimeCycleRecord, StrategicRuntimeIssue } from "./strategic-runtime-model";
import { strategicRuntimeIssue } from "./strategic-runtime-model";
import type { StrategicRuntimeApprovalPolicy } from "./strategic-runtime-approval-model";
import type { StrategicRuntimeApprovalDecision } from "./strategic-runtime-approval-model";
import { StrategicRuntimeApprovalPolicyEvaluator } from "./strategic-runtime-approval-policy";
import type { StrategicRuntimeReadinessRecord } from "./strategic-runtime-readiness-model";
import type {
  StrategicRuntimeExecutionAttempt,
  StrategicRuntimeExecutionOptions,
  StrategicRuntimeExecutionRecord,
  StrategicRuntimeExecutionStatus,
} from "./strategic-runtime-execution-model";
import { createDefaultStrategicRuntimeExecutionOptions } from "./strategic-runtime-execution-model";

export class StrategicRuntimeExecutionCoordinator {
  private readonly activeKeys = new Set<string>();

  constructor(
    private readonly policy: StrategicRuntimeApprovalPolicy,
    private readonly approvalEvaluator: StrategicRuntimeApprovalPolicyEvaluator,
    private readonly gateway: StrategicExecutionGateway,
    private readonly infrastructureAdapter: InfrastructureStrategicExecutionAdapter,
    private readonly purchasedServerExecutor: PurchasedServerExecutor,
    private readonly history: StrategicRuntimeHistoryStore | null = null,
    private readonly now: () => number = () => Date.now()
  ) {}

  executeIfApproved(
    runtimeRecord: StrategicRuntimeCycleRecord,
    readinessRecord: StrategicRuntimeReadinessRecord,
    options: Partial<StrategicRuntimeExecutionOptions> = {}
  ): StrategicRuntimeExecutionRecord {
    const startedAt = this.now();
    const executionOptions = createDefaultStrategicRuntimeExecutionOptions(options);
    const key = `${readinessRecord.decisionId ?? "none"}|${readinessRecord.opportunityId ?? "none"}`;

    if (this.activeKeys.has(key)) {
      const approvalDecision = this.approvalEvaluator.evaluate({
        runtimeRecord,
        readinessRecord,
        policy: this.policy,
        history: this.history?.snapshot() ?? null,
        evaluatedAt: startedAt,
        requestLiveExecution: executionOptions.requestLiveExecution,
      });
      return this.finishRecord({
        startedAt,
        runtimeRecord,
        readinessRecord,
        approvalDecision,
        gatewayResult: null,
        executionAttempt: null,
        executionResult: null,
        status: "not-approved",
        warnings: [],
        errors: [strategicRuntimeIssue("duplicate-execution-active", "An execution for this decision/opportunity is already active in this process.")],
        explanation: "Strategic runtime execution skipped because an equivalent attempt is already active.",
      });
    }

    this.activeKeys.add(key);
    try {
      const approvalDecision = this.approvalEvaluator.evaluate({
        runtimeRecord,
        readinessRecord,
        policy: this.policy,
        history: this.history?.snapshot() ?? null,
        evaluatedAt: startedAt,
        requestLiveExecution: executionOptions.requestLiveExecution,
      });

      if (approvalDecision.status !== "approved" || !approvalDecision.approval) {
        return this.finishRecord({
          startedAt,
          runtimeRecord,
          readinessRecord,
          approvalDecision,
          gatewayResult: null,
          executionAttempt: null,
          executionResult: null,
          status: mapApprovalStatus(approvalDecision.status),
          warnings: approvalDecision.warnings,
          errors: approvalDecision.errors,
          explanation: approvalDecision.explanation,
        });
      }

      const advisoryResult = composeReadyAdvisoryResult(runtimeRecord, readinessRecord);
      if (!advisoryResult) {
        return this.finishRecord({
          startedAt,
          runtimeRecord,
          readinessRecord,
          approvalDecision,
          gatewayResult: null,
          executionAttempt: null,
          executionResult: null,
          status: "invalid",
          warnings: [],
          errors: [strategicRuntimeIssue("missing-advisory-result", "Runtime record cannot be composed into a ready advisory result.")],
          explanation: "Strategic runtime execution cannot invoke gateway because advisory/readiness data is incomplete.",
        });
      }

      const gatewayResult = this.gateway.createHandoff(
        advisoryResult,
        approvalDecision.approval,
        {
          advisoryCycleId: approvalDecision.approval.advisoryCycleId,
          evaluatedAt: startedAt,
          maxApprovalAgeMs: this.policy.approvalLifetimeMs,
        }
      );

      if (gatewayResult.status !== "approved" || !gatewayResult.handoff) {
        return this.finishRecord({
          startedAt,
          runtimeRecord,
          readinessRecord,
          approvalDecision,
          gatewayResult,
          executionAttempt: null,
          executionResult: null,
          status: mapGatewayStatus(gatewayResult.status),
          warnings: [],
          errors: gatewayIssues(gatewayResult),
          explanation: gatewayResult.explanation,
        });
      }

      const opportunity = getInfrastructureOpportunity(readinessRecord);
      const plan = opportunity?.plan ?? null;
      const domainOptions = createPurchasedServerOptions(
        approvalDecision.dryRun,
        executionOptions,
        opportunity?.reserveRequired ?? readinessRecord.assemblyResult?.snapshot?.financialReserve ?? 0
      );
      const executionAttempt = createAttempt(
        runtimeRecord,
        readinessRecord,
        approvalDecision.id,
        gatewayResult.handoff.id,
        domainOptions,
        startedAt
      );
      const executionResult = this.infrastructureAdapter.execute({
        handoff: gatewayResult.handoff,
        opportunity,
        plan,
        executionOptions: domainOptions,
        executor: this.purchasedServerExecutor,
        evaluatedAt: this.now(),
        maxHandoffAgeMs: executionOptions.maxHandoffAgeMs ?? this.policy.approvalLifetimeMs,
        executorId: executionOptions.executorId,
      });

      return this.finishRecord({
        startedAt,
        runtimeRecord,
        readinessRecord,
        approvalDecision,
        gatewayResult,
        executionAttempt,
        executionResult,
        status: mapExecutionStatus(executionResult.status),
        warnings: executionResult.warnings.map((warning) => strategicRuntimeIssue("strategic-execution-warning", warning)),
        errors: executionResult.errors.map((error) => strategicRuntimeIssue("strategic-execution-error", error.message, error.field)),
        explanation: executionResult.explanation,
      });
    } catch (error) {
      return this.finishRecord({
        startedAt,
        runtimeRecord,
        readinessRecord,
        approvalDecision: createFailedApprovalDecision(
          this.policy,
          runtimeRecord,
          readinessRecord,
          startedAt,
          error
        ),
        gatewayResult: null,
        executionAttempt: null,
        executionResult: null,
        status: "failed",
        warnings: [],
        errors: [strategicRuntimeIssue("strategic-runtime-execution-failed", error instanceof Error ? error.message : String(error))],
        explanation: "Strategic runtime execution coordinator failed unexpectedly.",
      });
    } finally {
      this.activeKeys.delete(key);
    }
  }

  private finishRecord(input: {
    readonly startedAt: number;
    readonly runtimeRecord: StrategicRuntimeCycleRecord;
    readonly readinessRecord: StrategicRuntimeReadinessRecord;
    readonly approvalDecision: StrategicRuntimeExecutionRecord["approvalDecision"];
    readonly gatewayResult: StrategicExecutionHandoffResult | null;
    readonly executionAttempt: StrategicRuntimeExecutionAttempt | null;
    readonly executionResult: StrategicRuntimeExecutionRecord["executionResult"];
    readonly status: StrategicRuntimeExecutionStatus;
    readonly warnings: readonly StrategicRuntimeIssue[];
    readonly errors: readonly StrategicRuntimeIssue[];
    readonly explanation: string;
  }): StrategicRuntimeExecutionRecord {
    const completedAt = this.now();
    const record = freezeRecord({
      id: createRecordId(input.status, input.runtimeRecord.id, input.readinessRecord.id, input.startedAt),
      sourceRuntimeCycleId: input.runtimeRecord.id,
      readinessRecordId: input.readinessRecord.id,
      advisoryCycleId: input.readinessRecord.advisoryCycleId,
      decisionCycleId: input.readinessRecord.decisionCycleId,
      decisionId: input.readinessRecord.decisionId,
      opportunityId: input.readinessRecord.opportunityId,
      domain: input.readinessRecord.domain,
      attemptedAt: input.startedAt,
      completedAt,
      durationMs: Math.max(0, completedAt - input.startedAt),
      approvalDecision: input.approvalDecision,
      gatewayResult: input.gatewayResult,
      executionAttempt: input.executionAttempt,
      executionResult: input.executionResult,
      status: input.status,
      warnings: input.warnings,
      errors: input.errors,
      explanation: input.explanation,
    });

    this.history?.appendExecution(record);
    return record;
  }
}

function createFailedApprovalDecision(
  policy: StrategicRuntimeApprovalPolicy,
  runtimeRecord: StrategicRuntimeCycleRecord,
  readinessRecord: StrategicRuntimeReadinessRecord,
  evaluatedAt: number,
  error: unknown
): StrategicRuntimeApprovalDecision {
  const message = error instanceof Error ? error.message : String(error);

  return Object.freeze({
    id: [
      "strategic-runtime-approval",
      "failed",
      sanitize(policy.policyId),
      sanitize(runtimeRecord.id),
      sanitize(readinessRecord.id),
      evaluatedAt,
    ].join(":"),
    status: "failed",
    policyId: policy.policyId,
    policyVersion: policy.policyVersion,
    sourceRuntimeCycleId: runtimeRecord.id,
    readinessRecordId: readinessRecord.id,
    advisoryCycleId: readinessRecord.advisoryCycleId,
    decisionCycleId: readinessRecord.decisionCycleId,
    decisionId: readinessRecord.decisionId,
    opportunityId: readinessRecord.opportunityId,
    domain: readinessRecord.domain,
    opportunityKind: null,
    dryRun: true,
    evaluatedAt,
    approval: null,
    safeguards: Object.freeze([]),
    reasons: Object.freeze(["Runtime execution failed before approval could complete."]),
    warnings: Object.freeze([]),
    errors: Object.freeze([strategicRuntimeIssue("runtime-execution-exception", message)]),
    explanation: `Runtime execution failed before approval could complete: ${message}`,
  });
}

function composeReadyAdvisoryResult(
  runtimeRecord: StrategicRuntimeCycleRecord,
  readinessRecord: StrategicRuntimeReadinessRecord
): StrategicAdvisoryCycleResult<StrategicEvaluationContext> | null {
  const advisory = runtimeRecord.advisoryResult;
  if (!advisory || !advisory.decisionResult || !readinessRecord.readinessResult) {
    return null;
  }

  return Object.freeze({
    ...advisory,
    status: "ready",
    stoppedAt: "complete",
    readinessResult: readinessRecord.readinessResult,
    warnings: Object.freeze([...advisory.warnings]),
    errors: Object.freeze([...advisory.errors]),
    explanation: "Runtime readiness record composes this advisory cycle into a ready gateway input.",
  });
}

function getInfrastructureOpportunity(
  readinessRecord: StrategicRuntimeReadinessRecord
): InfrastructureStrategicOpportunity | null {
  const opportunity = readinessRecord.selectedDecision?.sourceOpportunity;
  if (!opportunity || opportunity.domain !== "infrastructure" || !("scope" in opportunity)) {
    return null;
  }

  return opportunity as InfrastructureStrategicOpportunity;
}

function createPurchasedServerOptions(
  dryRun: boolean,
  options: StrategicRuntimeExecutionOptions,
  reserve: number
): PurchasedServerExecutionOptions {
  return Object.freeze({
    dryRun,
    hostnamePrefix: options.hostnamePrefix,
    abortOnFirstFailure: options.abortOnFirstFailure,
    reserve,
  });
}

function createAttempt(
  runtimeRecord: StrategicRuntimeCycleRecord,
  readinessRecord: StrategicRuntimeReadinessRecord,
  approvalDecisionId: string,
  handoffId: string,
  executionOptions: PurchasedServerExecutionOptions,
  attemptedAt: number
): StrategicRuntimeExecutionAttempt {
  return Object.freeze({
    id: [
      "strategic-runtime-execution-attempt",
      sanitize(runtimeRecord.id),
      sanitize(readinessRecord.id),
      sanitize(handoffId),
      attemptedAt,
    ].join(":"),
    sourceRuntimeCycleId: runtimeRecord.id,
    readinessRecordId: readinessRecord.id,
    approvalDecisionId,
    handoffId,
    domain: "infrastructure",
    dryRun: executionOptions.dryRun,
    executionOptions,
    attemptedAt,
    explanation: executionOptions.dryRun
      ? "Infrastructure execution attempt is a dry-run."
      : "Infrastructure execution attempt is explicitly live.",
  });
}

function mapApprovalStatus(status: StrategicRuntimeExecutionRecord["approvalDecision"]["status"]): StrategicRuntimeExecutionStatus {
  if (status === "disabled" || status === "not-applicable" || status === "rejected") return "not-approved";
  if (status === "stale") return "stale";
  if (status === "invalid") return "invalid";
  return "failed";
}

function mapGatewayStatus(status: StrategicExecutionHandoffResult["status"]): StrategicRuntimeExecutionStatus {
  if (status === "stale") return "stale";
  if (status === "invalid") return "invalid";
  return "handoff-rejected";
}

function mapExecutionStatus(status: string): StrategicRuntimeExecutionStatus {
  if (status === "dry-run") return "dry-run";
  if (status === "completed") return "completed";
  if (status === "partially-completed") return "partially-completed";
  if (status === "stale") return "stale";
  if (status === "invalid") return "invalid";
  return "failed";
}

function gatewayIssues(result: StrategicExecutionHandoffResult): StrategicRuntimeIssue[] {
  return [
    ...result.validationErrors,
    ...result.staleReasons,
    ...result.readinessReasons,
    ...result.approvalReasons,
    ...result.errors,
  ].map((issue) => strategicRuntimeIssue("strategic-gateway-rejection", issue.message, issue.field));
}

function freezeRecord(record: StrategicRuntimeExecutionRecord): StrategicRuntimeExecutionRecord {
  return Object.freeze({
    ...record,
    warnings: Object.freeze([...record.warnings].sort(compareIssues)),
    errors: Object.freeze([...record.errors].sort(compareIssues)),
  });
}

function compareIssues(a: StrategicRuntimeIssue, b: StrategicRuntimeIssue): number {
  return `${a.code}|${a.subject ?? ""}|${a.message}`.localeCompare(`${b.code}|${b.subject ?? ""}|${b.message}`);
}

function createRecordId(
  status: string,
  runtimeRecordId: string,
  readinessRecordId: string,
  attemptedAt: number
): string {
  return `strategic-runtime-execution:${sanitize(status)}:${attemptedAt}:${hashString(`${runtimeRecordId}|${readinessRecordId}`)}`;
}

function sanitize(value: string): string {
  return value.replace(/[^a-zA-Z0-9:_-]/g, "-").replace(/^-|-$/g, "") || "none";
}

function hashString(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
