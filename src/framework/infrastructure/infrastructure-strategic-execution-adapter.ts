import type { StrategicExecutionHandoff } from "../strategy/strategic-execution-gateway";
import type {
  StrategicExecutionIssue,
  StrategicExecutionResult,
  StrategicExecutionStatus,
} from "../strategy/strategic-execution-result";
import type { InfrastructureStrategicOpportunity } from "./infrastructure-strategic-opportunity-evaluator";
import { getPurchasedServerPlanFingerprint } from "./purchased-server-plan-fingerprint";
import type {
  PurchasedServerExecutionOptions,
  PurchasedServerExecutionResult,
} from "./purchased-server-executor";
import type { PurchasedServerPlan } from "./purchased-server-planner";

export type PurchasedServerExecutor = (
  plan: PurchasedServerPlan,
  options: PurchasedServerExecutionOptions
) => PurchasedServerExecutionResult;

export interface InfrastructureStrategicExecutionAdapterInput {
  readonly handoff: StrategicExecutionHandoff | null;
  readonly opportunity: InfrastructureStrategicOpportunity | null;
  readonly plan: PurchasedServerPlan | null;
  readonly executionOptions: PurchasedServerExecutionOptions | null;
  readonly executor: PurchasedServerExecutor;
  readonly evaluatedAt: number;
  readonly maxHandoffAgeMs?: number;
  readonly executorId?: string;
}

export type InfrastructureStrategicExecutionResult =
  StrategicExecutionResult<PurchasedServerExecutionResult>;

export class InfrastructureStrategicExecutionAdapter {
  execute(
    input: InfrastructureStrategicExecutionAdapterInput
  ): InfrastructureStrategicExecutionResult {
    const executorId = input.executorId ?? "purchased-server-executor";
    const validationErrors = validateInput(input);
    const staleReasons = validationErrors.length === 0 ? validateStaleness(input) : [];

    if (validationErrors.length > 0) {
      return createResult({
        input,
        executorId,
        status: "invalid",
        errors: validationErrors,
        domainResult: null,
        retryRecommendation: "Fix infrastructure execution validation errors and request a new handoff if needed.",
        explanation: `Infrastructure strategic execution input is invalid: ${joinMessages(validationErrors)}`,
      });
    }

    if (staleReasons.length > 0) {
      return createResult({
        input,
        executorId,
        status: "stale",
        errors: staleReasons,
        domainResult: null,
        retryRecommendation: "Re-run the advisory cycle, approval gateway and infrastructure handoff before executing.",
        explanation: `Infrastructure strategic execution handoff is stale: ${joinMessages(staleReasons)}`,
      });
    }

    try {
      const domainResult = input.executor(
        input.plan as PurchasedServerPlan,
        input.executionOptions as PurchasedServerExecutionOptions
      );
      const status = mapPurchasedServerStatus(domainResult.status);

      return createResult({
        input,
        executorId,
        status,
        errors: domainResult.errors.map((message) => ({
          field: "domainResult",
          message,
        })),
        domainResult,
        retryRecommendation: getRetryRecommendation(status),
        explanation: createExecutionExplanation(status, domainResult),
      });
    } catch (error) {
      const message = formatError(error);

      return createResult({
        input,
        executorId,
        status: "failed",
        errors: [{ field: "executor", message }],
        domainResult: null,
        retryRecommendation: "Inspect the executor failure and retry only after confirming the plan is still valid.",
        explanation: `PurchasedServerExecutor failed unexpectedly: ${message}`,
      });
    }
  }
}

interface ResultInput {
  readonly input: InfrastructureStrategicExecutionAdapterInput;
  readonly executorId: string;
  readonly status: StrategicExecutionStatus;
  readonly errors: readonly StrategicExecutionIssue[];
  readonly domainResult: PurchasedServerExecutionResult | null;
  readonly retryRecommendation: string | null;
  readonly explanation: string;
}

function validateInput(
  input: InfrastructureStrategicExecutionAdapterInput
): StrategicExecutionIssue[] {
  const errors: StrategicExecutionIssue[] = [];
  const handoff = input.handoff;
  const opportunity = input.opportunity;
  const plan = input.plan;
  const options = input.executionOptions;

  if (!isValidTimestamp(input.evaluatedAt)) {
    errors.push({ field: "evaluatedAt", message: "Evaluation timestamp is invalid." });
  }

  if (
    input.maxHandoffAgeMs !== undefined &&
    (!Number.isFinite(input.maxHandoffAgeMs) || input.maxHandoffAgeMs < 0)
  ) {
    errors.push({ field: "maxHandoffAgeMs", message: "Maximum handoff age must be a non-negative finite number." });
  }

  if (!handoff) {
    errors.push({ field: "handoff", message: "Approved infrastructure handoff is required." });
    return errors;
  }

  validateHandoffStructure(handoff, errors);

  if (handoff.domain !== "infrastructure") {
    errors.push({ field: "handoff.domain", message: `Infrastructure adapter cannot execute domain ${handoff.domain}.` });
  }

  if (!opportunity) {
    errors.push({ field: "opportunity", message: "Infrastructure opportunity is required." });
  } else {
    validateOpportunity(handoff, opportunity, errors);
  }

  if (!plan) {
    errors.push({ field: "plan", message: "Purchased server plan is required." });
  } else if (opportunity) {
    validatePlan(opportunity, plan, errors);
  }

  if (!options) {
    errors.push({ field: "executionOptions", message: "Purchased server execution options are required." });
  } else {
    validateOptions(opportunity, options, errors);
  }

  return errors;
}

function validateHandoffStructure(
  handoff: StrategicExecutionHandoff,
  errors: StrategicExecutionIssue[]
): void {
  for (const [field, value] of [
    ["handoff.id", handoff.id],
    ["handoff.approvalId", handoff.approvalId],
    ["handoff.advisoryCycleId", handoff.advisoryCycleId],
    ["handoff.decisionCycleId", handoff.decisionCycleId],
    ["handoff.decisionId", handoff.decisionId],
    ["handoff.opportunityId", handoff.opportunityId],
    ["handoff.approvalSource", handoff.approvalSource],
  ] as const) {
    if (!value) {
      errors.push({ field, message: `${field} is required.` });
    }
  }

  if (!isValidTimestamp(handoff.approvedAt)) {
    errors.push({ field: "handoff.approvedAt", message: "Handoff approval timestamp is invalid." });
  }

  if (!isValidTimestamp(handoff.createdAt)) {
    errors.push({ field: "handoff.createdAt", message: "Handoff creation timestamp is invalid." });
  }

  if (
    isValidTimestamp(handoff.approvedAt) &&
    isValidTimestamp(handoff.createdAt) &&
    handoff.approvedAt > handoff.createdAt
  ) {
    errors.push({ field: "handoff.approvedAt", message: "Handoff approval timestamp cannot be after handoff creation." });
  }
}

function validateOpportunity(
  handoff: StrategicExecutionHandoff,
  opportunity: InfrastructureStrategicOpportunity,
  errors: StrategicExecutionIssue[]
): void {
  if (opportunity.domain !== "infrastructure") {
    errors.push({ field: "opportunity.domain", message: `Infrastructure opportunity domain must be infrastructure, got ${opportunity.domain}.` });
  }

  if (opportunity.scope !== "purchased-servers") {
    errors.push({ field: "opportunity.scope", message: "Infrastructure adapter only supports purchased-server opportunities." });
  }

  if (handoff.opportunityId !== opportunity.id) {
    errors.push({ field: "opportunity.id", message: "Opportunity id does not match handoff opportunity id." });
  }

  if (handoff.domain !== opportunity.domain) {
    errors.push({ field: "opportunity.domain", message: "Opportunity domain does not match handoff domain." });
  }

  if (opportunity.objectives && !opportunity.objectives.includes(handoff.objective)) {
    errors.push({ field: "opportunity.objectives", message: "Opportunity does not declare the handoff objective." });
  }

  if (!opportunity.planFingerprint) {
    errors.push({ field: "opportunity.planFingerprint", message: "Opportunity has no purchased-server plan fingerprint." });
  }
}

function validatePlan(
  opportunity: InfrastructureStrategicOpportunity,
  plan: PurchasedServerPlan,
  errors: StrategicExecutionIssue[]
): void {
  const fingerprint = getPurchasedServerPlanFingerprint(plan);

  if (fingerprint !== opportunity.planFingerprint) {
    errors.push({ field: "plan.fingerprint", message: "Purchased server plan fingerprint does not match selected opportunity." });
  }

  if (plan.totalCost !== opportunity.planCost || plan.totalCost !== opportunity.cost) {
    errors.push({ field: "plan.totalCost", message: "Purchased server plan cost does not match selected opportunity cost." });
  }

  if (plan.netRamGain !== opportunity.netRamGain) {
    errors.push({ field: "plan.netRamGain", message: "Purchased server plan RAM gain does not match selected opportunity." });
  }

  if (plan.steps.length === 0) {
    errors.push({ field: "plan.steps", message: "Purchased server plan has no execution steps." });
  }
}

function validateOptions(
  opportunity: InfrastructureStrategicOpportunity | null,
  options: PurchasedServerExecutionOptions,
  errors: StrategicExecutionIssue[]
): void {
  if (typeof options.dryRun !== "boolean") {
    errors.push({ field: "executionOptions.dryRun", message: "dryRun option must be explicit." });
  }

  if (typeof options.abortOnFirstFailure !== "boolean") {
    errors.push({ field: "executionOptions.abortOnFirstFailure", message: "abortOnFirstFailure option must be explicit." });
  }

  if (!options.hostnamePrefix || options.hostnamePrefix.trim().length === 0) {
    errors.push({ field: "executionOptions.hostnamePrefix", message: "hostnamePrefix option is required." });
  }

  if (!Number.isFinite(options.reserve) || options.reserve < 0) {
    errors.push({ field: "executionOptions.reserve", message: "reserve option must be a non-negative finite number." });
  }

  if (opportunity && options.reserve !== opportunity.reserveRequired) {
    errors.push({ field: "executionOptions.reserve", message: "Execution reserve does not match approved opportunity reserve." });
  }
}

function validateStaleness(
  input: InfrastructureStrategicExecutionAdapterInput
): StrategicExecutionIssue[] {
  const handoff = input.handoff as StrategicExecutionHandoff;
  const errors: StrategicExecutionIssue[] = [];

  if (handoff.createdAt > input.evaluatedAt) {
    errors.push({ field: "handoff.createdAt", message: "Handoff was created after adapter evaluation timestamp." });
  }

  if (
    input.maxHandoffAgeMs !== undefined &&
    input.evaluatedAt - handoff.createdAt > input.maxHandoffAgeMs
  ) {
    errors.push({ field: "handoff.createdAt", message: "Handoff exceeds maximum allowed age." });
  }

  return errors;
}

function createResult(input: ResultInput): InfrastructureStrategicExecutionResult {
  const handoff = input.input.handoff;

  return Object.freeze({
    executionId: createExecutionId(input),
    status: input.status,
    executedAt: input.input.evaluatedAt,
    advisoryCycleId: handoff?.advisoryCycleId ?? "none",
    approvalId: handoff?.approvalId ?? "none",
    handoffId: handoff?.id ?? "none",
    decisionId: handoff?.decisionId ?? "none",
    opportunityId: handoff?.opportunityId ?? "none",
    strategicDomain: handoff?.domain ?? "infrastructure",
    strategicGoal: handoff?.goal ?? "complete-bitnode",
    strategicObjective: handoff?.objective ?? "increase-compute-capacity",
    executorId: input.executorId,
    dryRun: input.input.executionOptions?.dryRun ?? false,
    warnings: Object.freeze([]),
    errors: Object.freeze([...input.errors]),
    retryRecommendation: input.retryRecommendation,
    explanation: input.explanation,
    domainResult: input.domainResult,
  });
}

function mapPurchasedServerStatus(
  status: PurchasedServerExecutionResult["status"]
): StrategicExecutionStatus {
  if (status === "completed") {
    return "completed";
  }

  if (status === "partially-completed") {
    return "partially-completed";
  }

  if (status === "dry-run") {
    return "dry-run";
  }

  return "failed";
}

function getRetryRecommendation(status: StrategicExecutionStatus): string | null {
  if (status === "failed") {
    return "Review the purchased-server execution errors and retry only if the same plan remains valid.";
  }

  if (status === "partially-completed") {
    return "Review partial purchased-server execution before retrying any remaining actions.";
  }

  if (status === "dry-run") {
    return "Dry-run only. Execute again with explicit non-dry-run options after manual review.";
  }

  return null;
}

function createExecutionExplanation(
  status: StrategicExecutionStatus,
  domainResult: PurchasedServerExecutionResult
): string {
  return `Purchased server execution mapped to ${status}: ` +
    `${domainResult.actionsSucceeded} succeeded, ` +
    `${domainResult.actionsFailed} failed, ` +
    `${domainResult.actionsSkipped} skipped.`;
}

function createExecutionId(input: ResultInput): string {
  const handoff = input.input.handoff;

  return [
    "strategic-execution",
    sanitize(handoff?.id ?? "none"),
    sanitize(input.executorId),
    input.input.evaluatedAt,
  ].join(":");
}

function isValidTimestamp(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function joinMessages(issues: readonly StrategicExecutionIssue[]): string {
  return issues.map((issue) => issue.message).join(" ");
}

function sanitize(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-|-$/g, "") || "none";
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
