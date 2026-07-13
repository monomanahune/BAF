import type {
  StrategicClass,
  StrategicEfficiencyMetric,
  StrategicEvaluationContext,
  StrategicImpact,
  StrategicOpportunity,
} from "../strategy/strategic-decision";
import type {
  StrategicEvaluationError,
  StrategicEvaluationResult,
  StrategicOpportunityEvaluator,
} from "../strategy/strategic-evaluator";
import type { AugmentationSnapshot } from "./augmentation-observation";
import { AugmentationPurchasePlanner } from "./augmentation-purchase-planner";
import {
  DEFAULT_AUGMENTATION_PURCHASE_PLANNING_OPTIONS,
  type AugmentationPlanningIssue,
  type AugmentationPurchasePlan,
  type AugmentationPurchasePlanningOptions,
  type AugmentationPurchasePlanningRequest,
  type AugmentationPurchasePlanningResult,
} from "./augmentation-purchase-planning";
import type { AugmentationPricingConfiguration } from "./augmentation-pricing-model";
import {
  createAugmentationTargetPortfolio,
  type AugmentationTargetPortfolio,
} from "./augmentation-target-portfolio";

export type AugmentationPortfolioApplicabilityStatus =
  | "applicable"
  | "missing-snapshot"
  | "invalid-context"
  | "invalid-portfolio"
  | "unsupported-goal"
  | "unaligned-objective";

export interface AugmentationPlanningService {
  plan(
    snapshot: AugmentationSnapshot,
    request: AugmentationPurchasePlanningRequest
  ): AugmentationPurchasePlanningResult;
}

export interface AugmentationOpportunityEvaluatorConfiguration {
  readonly snapshot: AugmentationSnapshot | null;
  readonly portfolio: AugmentationTargetPortfolio;
  readonly pricing: AugmentationPricingConfiguration;
  readonly planningOptions?: AugmentationPurchasePlanningOptions;
  readonly planner?: AugmentationPlanningService;
}

export interface AugmentationOpportunityTraceability {
  readonly portfolioId: string;
  readonly snapshotObservedAt: number;
  readonly planningRequestId: string;
  readonly planningResultStatus: AugmentationPurchasePlanningResult["status"];
  readonly planId: string;
  readonly portfolio: AugmentationTargetPortfolio;
  readonly snapshot: AugmentationSnapshot;
  readonly planningRequest: AugmentationPurchasePlanningRequest;
  readonly planningResult: AugmentationPurchasePlanningResult;
  readonly plan: AugmentationPurchasePlan;
}

export interface AugmentationStrategicOpportunity extends StrategicOpportunity {
  readonly domain: "augmentations";
  readonly reserveRequired: number;
  readonly spendableBudget: number;
  readonly targetCount: number;
  readonly projectedPurchaseCount: number;
  readonly prerequisiteCount: number;
  readonly alreadySatisfiedTargetCount: number;
  readonly expectedValueAvailable: false;
  readonly traceability: AugmentationOpportunityTraceability;
}

export interface AugmentationStrategicEvaluationResult extends StrategicEvaluationResult {
  readonly domain: "augmentations";
  readonly applicability: AugmentationPortfolioApplicabilityStatus;
  readonly portfolio: AugmentationTargetPortfolio;
  readonly snapshot: AugmentationSnapshot | null;
  readonly planningRequest: AugmentationPurchasePlanningRequest | null;
  readonly planningResult: AugmentationPurchasePlanningResult | null;
  readonly executableOpportunities: AugmentationStrategicOpportunity[];
  readonly theoreticalOpportunities: AugmentationStrategicOpportunity[];
}

const SUPPORTED_STRATEGIC_CLASSES: readonly StrategicClass[] = Object.freeze([
  "required",
  "progression",
  "investment",
  "optimization",
  "optional",
]);

const SUPPORTED_EFFICIENCY_METRICS = new Set<string>([
  "ram-gain-per-money",
  "money-gain-per-money",
  "reputation-gain-per-money",
  "xp-gain-per-money",
  "time-saved-per-money",
]);

export class AugmentationStrategicOpportunityEvaluator
  implements StrategicOpportunityEvaluator
{
  readonly id = "augmentation-strategic-opportunity-evaluator";
  readonly domain = "augmentations" as const;
  readonly portfolio: AugmentationTargetPortfolio;

  private readonly snapshot: AugmentationSnapshot | null;
  private readonly pricing: AugmentationPricingConfiguration;
  private readonly planningOptions: AugmentationPurchasePlanningOptions;
  private readonly planner: AugmentationPlanningService;

  constructor(configuration: AugmentationOpportunityEvaluatorConfiguration) {
    this.snapshot = configuration.snapshot;
    this.portfolio = createAugmentationTargetPortfolio(configuration.portfolio);
    this.pricing = Object.freeze({ ...configuration.pricing });
    this.planningOptions = Object.freeze({
      ...(configuration.planningOptions ?? DEFAULT_AUGMENTATION_PURCHASE_PLANNING_OPTIONS),
    });
    this.planner = configuration.planner ?? new AugmentationPurchasePlanner();
  }

  evaluate(context: StrategicEvaluationContext): AugmentationStrategicEvaluationResult {
    const applicability = evaluateApplicability(
      this.snapshot,
      this.portfolio,
      context
    );

    if (applicability.status !== "applicable" || !this.snapshot) {
      return createEvaluationResult({
        evaluatorId: this.id,
        applicability: applicability.status,
        portfolio: this.portfolio,
        snapshot: this.snapshot,
        status: applicability.status === "invalid-portfolio"
          || applicability.status === "invalid-context"
          ? "failed"
          : "skipped",
        skippedReason: applicability.explanation,
        diagnostic: applicability.explanation,
        errors: applicability.status === "invalid-portfolio"
          || applicability.status === "invalid-context"
          ? [evaluationError(this.id, applicability.explanation)]
          : [],
      });
    }

    const planningRequest = createPlanningRequest(
      this.snapshot,
      this.portfolio,
      context,
      this.pricing,
      this.planningOptions
    );
    let planningResult: AugmentationPurchasePlanningResult;

    try {
      planningResult = this.planner.plan(this.snapshot, planningRequest);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return createEvaluationResult({
        evaluatorId: this.id,
        applicability: "applicable",
        portfolio: this.portfolio,
        snapshot: this.snapshot,
        planningRequest,
        status: "failed",
        skippedReason: null,
        diagnostic: `Augmentation purchase planner threw unexpectedly: ${message}`,
        errors: [evaluationError(this.id, message)],
      });
    }

    return mapPlanningResult(
      this.id,
      this.portfolio,
      this.snapshot,
      planningRequest,
      planningResult,
      context
    );
  }
}

interface ApplicabilityEvaluation {
  readonly status: AugmentationPortfolioApplicabilityStatus;
  readonly explanation: string;
}

function evaluateApplicability(
  snapshot: AugmentationSnapshot | null,
  portfolio: AugmentationTargetPortfolio,
  context: StrategicEvaluationContext
): ApplicabilityEvaluation {
  if (!snapshot) {
    return {
      status: "missing-snapshot",
      explanation: "The explicit augmentation portfolio cannot be evaluated without its required snapshot.",
    };
  }

  const contextIssue = validateContext(context);
  if (contextIssue) {
    return { status: "invalid-context", explanation: contextIssue };
  }

  const portfolioIssue = validatePortfolio(portfolio);
  if (portfolioIssue) {
    return { status: "invalid-portfolio", explanation: portfolioIssue };
  }

  if (!context.strategicGoal || !portfolio.supportedGoals.includes(context.strategicGoal)) {
    return {
      status: "unsupported-goal",
      explanation: context.strategicGoal
        ? `Strategic goal ${context.strategicGoal} is not explicitly supported by portfolio ${portfolio.id}.`
        : `Portfolio ${portfolio.id} requires an explicit active strategic goal.`,
    };
  }

  if (!context.activeObjective || !portfolio.alignedObjectives.includes(context.activeObjective)) {
    return {
      status: "unaligned-objective",
      explanation: context.activeObjective
        ? `Strategic objective ${context.activeObjective} is not explicitly aligned with portfolio ${portfolio.id}.`
        : `Portfolio ${portfolio.id} requires an explicit active strategic objective.`,
    };
  }

  return {
    status: "applicable",
    explanation: `Portfolio ${portfolio.id} explicitly supports goal ${context.strategicGoal} and objective ${context.activeObjective}.`,
  };
}

function validateContext(context: StrategicEvaluationContext): string | null {
  if (!isNonNegativeFinite(context.availableMoney)) {
    return "Strategic availableMoney must be finite and non-negative.";
  }
  if (!isNonNegativeFinite(context.financialReserve)) {
    return "Strategic financialReserve must be finite and non-negative.";
  }
  if (!isNonNegativeFinite(context.horizonSeconds)) {
    return "Strategic horizonSeconds must be finite and non-negative.";
  }
  return null;
}

function validatePortfolio(portfolio: AugmentationTargetPortfolio): string | null {
  if (!portfolio.id || !portfolio.title || !portfolio.purpose || !portfolio.explanation) {
    return "Augmentation portfolio id, title, purpose and explanation must be non-empty.";
  }
  if (portfolio.targets.length === 0) {
    return `Augmentation portfolio ${portfolio.id} must contain at least one explicit target.`;
  }
  if (portfolio.supportedGoals.length === 0 || portfolio.alignedObjectives.length === 0) {
    return `Augmentation portfolio ${portfolio.id} must declare supported goals and aligned objectives.`;
  }
  if (portfolio.supportedGoals.some((goal) => !goal)
    || portfolio.alignedObjectives.some((objective) => !objective)) {
    return `Augmentation portfolio ${portfolio.id} contains an empty goal or objective identifier.`;
  }
  if (!SUPPORTED_STRATEGIC_CLASSES.includes(portfolio.strategicClass)) {
    return `Augmentation portfolio ${portfolio.id} has an unsupported strategic class.`;
  }
  if (portfolio.strategicClass === "required" && !portfolio.requiredJustification) {
    return `Required portfolio ${portfolio.id} must explicitly justify why the active objective cannot be completed without it.`;
  }

  const targetIds = new Set<string>();
  const targetNames = new Set<string>();
  for (const target of portfolio.targets) {
    const targetId = target.targetId ?? `target:${target.name}`;
    if (!target.name || targetNames.has(target.name)) {
      return `Portfolio ${portfolio.id} contains an empty or duplicate target name: ${target.name || "<empty>"}.`;
    }
    if (!Number.isInteger(target.desiredFinalCount) || target.desiredFinalCount <= 0) {
      return `Portfolio target ${target.name} must request a positive integer final multiplicity.`;
    }
    if (typeof target.includePrerequisites !== "boolean") {
      return `Portfolio target ${target.name} must explicitly declare prerequisite inclusion.`;
    }
    if (!targetId || targetIds.has(targetId)) {
      return `Portfolio ${portfolio.id} contains an empty or duplicate target id: ${targetId || "<empty>"}.`;
    }
    if (target.acceptableFactions) {
      const factions = new Set(target.acceptableFactions);
      if (target.acceptableFactions.some((faction) => !faction)
        || factions.size !== target.acceptableFactions.length) {
        return `Portfolio target ${target.name} contains an empty or duplicate acceptable faction.`;
      }
    }
    targetNames.add(target.name);
    targetIds.add(targetId);
  }

  const impactIssue = validateImpact(portfolio.impact);
  if (impactIssue) return impactIssue;

  if ((portfolio.etaImpact || (portfolio.efficiencyMetrics?.length ?? 0) > 0)
    && (portfolio.evidence?.length ?? 0) === 0) {
    return `Portfolio ${portfolio.id} must cite explicit evidence for ETA or efficiency metadata.`;
  }

  if (portfolio.evidence) {
    const evidenceIds = new Set(portfolio.evidence.map((evidence) => evidence.id));
    if (portfolio.evidence.some((evidence) => !evidence.id || !evidence.source || !evidence.explanation)
      || evidenceIds.size !== portfolio.evidence.length) {
      return `Portfolio ${portfolio.id} contains incomplete or duplicate evidence metadata.`;
    }
  }

  if (portfolio.etaImpact) {
    const eta = portfolio.etaImpact;
    if (!portfolio.alignedObjectives.includes(eta.objective)
      || eta.confidence === "unknown"
      || !eta.explanation
      || !isNonNegativeFinite(eta.reductionSeconds)
      || !isOptionalNonNegativeFinite(eta.baselineEtaSeconds)
      || !isOptionalNonNegativeFinite(eta.projectedEtaSeconds)) {
      return `Portfolio ${portfolio.id} contains unsupported or incomplete ETA evidence.`;
    }
  }

  for (const metric of portfolio.efficiencyMetrics ?? []) {
    const metricIssue = validateEfficiencyMetric(metric);
    if (metricIssue) return `Portfolio ${portfolio.id}: ${metricIssue}`;
  }

  return null;
}

function validateImpact(impact: Readonly<StrategicImpact> | undefined): string | null {
  if (!impact) return null;
  const values = Object.values(impact);
  if (values.some((value) => !isNonNegativeFinite(value))) {
    return "Explicit augmentation portfolio impact values must be finite and non-negative.";
  }
  return null;
}

function validateEfficiencyMetric(metric: Readonly<StrategicEfficiencyMetric>): string | null {
  if (!SUPPORTED_EFFICIENCY_METRICS.has(metric.type)) {
    return `efficiency metric ${metric.type} is not supported by the current comparison policy.`;
  }
  if (!isNonNegativeFinite(metric.value)
    || !isPositiveFinite(metric.horizonSeconds)
    || !metric.unit
    || !metric.explanation) {
    return `efficiency metric ${metric.type} is structurally incomplete.`;
  }
  return null;
}

function createPlanningRequest(
  snapshot: AugmentationSnapshot,
  portfolio: AugmentationTargetPortfolio,
  context: StrategicEvaluationContext,
  pricing: AugmentationPricingConfiguration,
  options: AugmentationPurchasePlanningOptions
): AugmentationPurchasePlanningRequest {
  return Object.freeze({
    snapshotObservedAt: snapshot.observedAt,
    targets: portfolio.targets,
    availableMoney: context.availableMoney,
    financialReserve: context.financialReserve,
    pricing,
    options,
  });
}

function mapPlanningResult(
  evaluatorId: string,
  portfolio: AugmentationTargetPortfolio,
  snapshot: AugmentationSnapshot,
  planningRequest: AugmentationPurchasePlanningRequest,
  planningResult: AugmentationPurchasePlanningResult,
  context: StrategicEvaluationContext
): AugmentationStrategicEvaluationResult {
  switch (planningResult.status) {
    case "planned": {
      if (!isCompletePlan(planningResult.plan) || planningResult.errors.length > 0) {
        return malformedPlanFailure(
          evaluatorId,
          portfolio,
          snapshot,
          planningRequest,
          planningResult,
          "Planner returned planned without a structurally complete plan."
        );
      }
      const opportunity = createOpportunity(
        portfolio,
        snapshot,
        planningRequest,
        planningResult,
        planningResult.plan,
        context
      );
      return createEvaluationResult({
        evaluatorId,
        applicability: "applicable",
        portfolio,
        snapshot,
        planningRequest,
        planningResult,
        status: "completed",
        executableOpportunities: [opportunity],
        skippedReason: null,
        diagnostic: `Planner produced one complete executable opportunity for portfolio ${portfolio.id}.`,
      });
    }

    case "unaffordable": {
      if (!isCompleteUnaffordableResult(planningResult)) {
        return createEvaluationResult({
          evaluatorId,
          applicability: "applicable",
          portfolio,
          snapshot,
          planningRequest,
          planningResult,
          status: "no-opportunity",
          skippedReason: "The unaffordable planner result was not structurally complete; no theoretical opportunity was emitted.",
          diagnostic: createPlannerDiagnostic(planningResult),
        });
      }
      const opportunity = createOpportunity(
        portfolio,
        snapshot,
        planningRequest,
        planningResult,
        planningResult.plan,
        context
      );
      return createEvaluationResult({
        evaluatorId,
        applicability: "applicable",
        portfolio,
        snapshot,
        planningRequest,
        planningResult,
        status: "completed",
        theoreticalOpportunities: [opportunity],
        skippedReason: null,
        diagnostic: `Planner produced one complete theoretical opportunity whose only blocker is spendable budget. ${planningResult.explanation}`,
      });
    }

    case "nothing-to-plan":
      return createEvaluationResult({
        evaluatorId,
        applicability: "applicable",
        portfolio,
        snapshot,
        planningRequest,
        planningResult,
        status: "no-opportunity",
        skippedReason: "The explicit augmentation portfolio is already satisfied.",
        diagnostic: createPlannerDiagnostic(planningResult),
      });

    case "blocked":
    case "partial":
      return createEvaluationResult({
        evaluatorId,
        applicability: "applicable",
        portfolio,
        snapshot,
        planningRequest,
        planningResult,
        status: "no-opportunity",
        skippedReason: planningResult.explanation,
        diagnostic: createPlannerDiagnostic(planningResult),
      });

    case "invalid":
    case "failed":
      return createEvaluationResult({
        evaluatorId,
        applicability: "applicable",
        portfolio,
        snapshot,
        planningRequest,
        planningResult,
        status: "failed",
        skippedReason: null,
        diagnostic: createPlannerDiagnostic(planningResult),
        errors: planningResult.errors.length > 0
          ? planningResult.errors.map((issue) => evaluationError(evaluatorId, formatIssue(issue)))
          : [evaluationError(evaluatorId, planningResult.explanation)],
      });
  }
}

function isCompletePlan(plan: AugmentationPurchasePlan | null): plan is AugmentationPurchasePlan {
  return plan !== null
    && plan.complete
    && plan.blockedTargets.length === 0
    && plan.unknownFacts.length === 0
    && Number.isFinite(plan.totalProjectedCost);
}

function isCompleteUnaffordableResult(
  result: AugmentationPurchasePlanningResult
): result is AugmentationPurchasePlanningResult & { readonly plan: AugmentationPurchasePlan } {
  const plan = result.plan;
  return result.errors.length === 0
    && isCompletePlan(plan)
    && plan.totalProjectedCost > plan.spendableBudget
    && plan.targetsAlreadySatisfied.length + plan.targetsSatisfiedByPlan.length
      === plan.originalTargets.length;
}

function malformedPlanFailure(
  evaluatorId: string,
  portfolio: AugmentationTargetPortfolio,
  snapshot: AugmentationSnapshot,
  planningRequest: AugmentationPurchasePlanningRequest,
  planningResult: AugmentationPurchasePlanningResult,
  message: string
): AugmentationStrategicEvaluationResult {
  return createEvaluationResult({
    evaluatorId,
    applicability: "applicable",
    portfolio,
    snapshot,
    planningRequest,
    planningResult,
    status: "failed",
    skippedReason: null,
    diagnostic: `${message} ${createPlannerDiagnostic(planningResult)}`,
    errors: [evaluationError(evaluatorId, message)],
  });
}

function createOpportunity(
  portfolio: AugmentationTargetPortfolio,
  snapshot: AugmentationSnapshot,
  planningRequest: AugmentationPurchasePlanningRequest,
  planningResult: AugmentationPurchasePlanningResult,
  plan: AugmentationPurchasePlan,
  context: StrategicEvaluationContext
): AugmentationStrategicOpportunity {
  const planningRequestId = createPlanningRequestId(portfolio, planningRequest);
  const traceability: AugmentationOpportunityTraceability = Object.freeze({
    portfolioId: portfolio.id,
    snapshotObservedAt: snapshot.observedAt,
    planningRequestId,
    planningResultStatus: planningResult.status,
    planId: plan.planId,
    portfolio,
    snapshot,
    planningRequest,
    planningResult,
    plan,
  });
  const opportunityId = createOpportunityId(
    portfolio,
    context,
    planningRequestId,
    plan
  );
  const objectives = [...portfolio.alignedObjectives];
  Object.freeze(objectives);
  const impact = Object.freeze({ ...(portfolio.impact ?? {}) });
  const efficiencyMetrics = portfolio.efficiencyMetrics
    ? portfolio.efficiencyMetrics.map((metric) => ({ ...metric }))
    : undefined;
  if (efficiencyMetrics) Object.freeze(efficiencyMetrics);
  const etaImpact = portfolio.etaImpact
    ? Object.freeze({ ...portfolio.etaImpact })
    : undefined;

  return Object.freeze({
    id: opportunityId,
    domain: "augmentations",
    title: portfolio.title,
    cost: plan.totalProjectedCost,
    // The shared contract requires this field. Zero means unavailable here; it
    // is not a score and the active comparison policy does not use it.
    expectedValue: 0,
    expectedValueAvailable: false,
    horizonSeconds: context.horizonSeconds,
    impact,
    strategicClass: portfolio.strategicClass,
    objectives,
    etaImpact,
    efficiencyMetrics,
    reason: `${portfolio.purpose} ${portfolio.explanation} ${plan.explanation}`,
    reserveRequired: planningRequest.financialReserve,
    spendableBudget: plan.spendableBudget,
    targetCount: portfolio.targets.length,
    projectedPurchaseCount: plan.purchases.length,
    prerequisiteCount: plan.prerequisiteClosure.filter((entry) => entry.relationship === "prerequisite").length,
    alreadySatisfiedTargetCount: plan.targetsAlreadySatisfied.length,
    traceability,
  });
}

interface EvaluationResultInput {
  readonly evaluatorId: string;
  readonly applicability: AugmentationPortfolioApplicabilityStatus;
  readonly portfolio: AugmentationTargetPortfolio;
  readonly snapshot: AugmentationSnapshot | null;
  readonly planningRequest?: AugmentationPurchasePlanningRequest | null;
  readonly planningResult?: AugmentationPurchasePlanningResult | null;
  readonly status: StrategicEvaluationResult["status"];
  readonly executableOpportunities?: AugmentationStrategicOpportunity[];
  readonly theoreticalOpportunities?: AugmentationStrategicOpportunity[];
  readonly skippedReason: string | null;
  readonly diagnostic: string;
  readonly errors?: StrategicEvaluationError[];
}

function createEvaluationResult(
  input: EvaluationResultInput
): AugmentationStrategicEvaluationResult {
  const executableOpportunities = input.executableOpportunities ?? [];
  const theoreticalOpportunities = input.theoreticalOpportunities ?? [];
  const errors = input.errors ?? [];
  Object.freeze(executableOpportunities);
  Object.freeze(theoreticalOpportunities);
  Object.freeze(errors);

  return Object.freeze({
    evaluatorId: input.evaluatorId,
    domain: "augmentations",
    applicability: input.applicability,
    portfolio: input.portfolio,
    snapshot: input.snapshot,
    planningRequest: input.planningRequest ?? null,
    planningResult: input.planningResult ?? null,
    status: input.status,
    executableOpportunities,
    theoreticalOpportunities,
    skippedReason: input.skippedReason,
    diagnostic: input.diagnostic,
    errors,
  });
}

function createPlannerDiagnostic(result: AugmentationPurchasePlanningResult): string {
  const warningSummary = result.warnings.map(formatIssue).sort().join(" | ");
  const errorSummary = result.errors.map(formatIssue).sort().join(" | ");
  return [
    `Planner status=${result.status}.`,
    result.explanation,
    warningSummary ? `Warnings: ${warningSummary}` : "Warnings: none.",
    errorSummary ? `Diagnostics: ${errorSummary}` : "Diagnostics: none.",
  ].join(" ");
}

function formatIssue(issue: AugmentationPlanningIssue): string {
  return [
    issue.code,
    issue.augmentationName ?? "",
    issue.faction ?? "",
    [...issue.targetIds].sort().join(","),
    issue.message,
  ].join("|");
}

function evaluationError(
  evaluatorId: string,
  message: string
): StrategicEvaluationError {
  return Object.freeze({ evaluatorId, domain: "augmentations", message });
}

function createPlanningRequestId(
  portfolio: AugmentationTargetPortfolio,
  request: AugmentationPurchasePlanningRequest
): string {
  const source = [
    portfolio.id,
    request.snapshotObservedAt,
    request.availableMoney,
    request.financialReserve,
    request.pricing.standardPurchaseMultiplier,
    request.pricing.neuroFluxLevelMultiplier,
    request.pricing.shadowsOfAnarchyPurchaseMultiplier,
    request.pricing.shadowsOfAnarchyReputationMultiplier,
    ...request.targets.map((target) => [
      target.targetId ?? `target:${target.name}`,
      target.name,
      target.desiredFinalCount,
      target.includePrerequisites,
      target.acceptableFactions?.join(",") ?? "",
    ].join(":")),
  ].join("|");
  return `augmentation-planning-request:${hashString(source)}`;
}

function createOpportunityId(
  portfolio: AugmentationTargetPortfolio,
  context: StrategicEvaluationContext,
  planningRequestId: string,
  plan: AugmentationPurchasePlan
): string {
  const source = [
    portfolio.id,
    planningRequestId,
    plan.planId,
    context.strategicGoal ?? "none",
    context.activeObjective ?? "none",
    plan.totalProjectedCost,
  ].join("|");
  return `augmentations:${hashString(source)}`;
}

function hashString(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function isNonNegativeFinite(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isPositiveFinite(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isOptionalNonNegativeFinite(value: number | undefined): boolean {
  return value === undefined || isNonNegativeFinite(value);
}
