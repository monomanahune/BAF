import {
  createStrategicDecision,
  type StrategicEvaluationContext,
  type StrategicOpportunity,
} from "./strategic-decision";
import {
  LexicographicStrategicComparisonPolicy,
  type StrategicComparisonResult,
  type StrategicComparisonPolicy,
} from "./strategic-comparison";
import type {
  StrategicDecisionCycleResult,
  StrategicEvaluationError,
  StrategicEvaluationResult,
  StrategicOpportunityEvaluator,
  StrategicDecisionEngine,
} from "./strategic-evaluator";

export class AdvisoryStrategicDecisionEngine<
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> implements StrategicDecisionEngine<TContext> {
  constructor(
    private readonly comparisonPolicy: StrategicComparisonPolicy<TContext> =
      new LexicographicStrategicComparisonPolicy<TContext>()
  ) {}

  evaluate(
    context: TContext,
    evaluators: StrategicOpportunityEvaluator<TContext>[]
  ): StrategicDecisionCycleResult<TContext> {
    const cycleId = createCycleId(context);
    const evaluatorResults = evaluateAll(context, evaluators);
    const errors = collectErrors(evaluatorResults);
    const executableOpportunities = collectExecutableOpportunities(evaluatorResults);
    const ambiguityReasons = createAmbiguityReasons(executableOpportunities);

    if (errors.length > 0) {
      return {
        cycleId,
        status: "evaluation-failed",
        context,
        evaluatorResults,
        executableOpportunityCount: executableOpportunities.length,
        selectedDecision: null,
        comparisonResult: null,
        diagnostic: `Evaluation failed in ${errors.length} evaluator(s).`,
        ambiguityReasons,
        errors,
      };
    }

    if (executableOpportunities.length === 0) {
      return {
        cycleId,
        status: "no-opportunity",
        context,
        evaluatorResults,
        executableOpportunityCount: 0,
        selectedDecision: null,
        comparisonResult: null,
        diagnostic: "No executable strategic opportunity was produced.",
        ambiguityReasons: [],
        errors: [],
      };
    }

    if (executableOpportunities.length === 1) {
      return createSelectedCycleResult(
        cycleId,
        context,
        evaluatorResults,
        executableOpportunities[0],
        null
      );
    }

    const comparisonResult = this.comparisonPolicy.compare(context, executableOpportunities);

    if (comparisonResult.status === "selected" && comparisonResult.selectedOpportunity) {
      return createSelectedCycleResult(
        cycleId,
        context,
        evaluatorResults,
        comparisonResult.selectedOpportunity,
        comparisonResult
      );
    }

    if (comparisonResult.status === "no-eligible-opportunity") {
      return {
        cycleId,
        status: "no-opportunity",
        context,
        evaluatorResults,
        executableOpportunityCount: executableOpportunities.length,
        selectedDecision: null,
        comparisonResult,
        diagnostic: comparisonResult.diagnostic,
        ambiguityReasons: [],
        errors: [],
      };
    }

    {
      return {
        cycleId,
        status: "ambiguous",
        context,
        evaluatorResults,
        executableOpportunityCount: executableOpportunities.length,
        selectedDecision: null,
        comparisonResult,
        diagnostic: comparisonResult.diagnostic,
        ambiguityReasons: comparisonResult.ambiguityReason
          ? [comparisonResult.ambiguityReason]
          : ambiguityReasons,
        errors: [],
      };
    }
  }
}

function createSelectedCycleResult<TContext extends StrategicEvaluationContext>(
  cycleId: string,
  context: TContext,
  evaluatorResults: StrategicEvaluationResult[],
  opportunity: StrategicOpportunity,
  comparisonResult: StrategicComparisonResult | null
): StrategicDecisionCycleResult<TContext> {
  return {
    cycleId,
    status: "selected",
    context,
    evaluatorResults,
    executableOpportunityCount: collectExecutableOpportunities(evaluatorResults).length,
    selectedDecision: createStrategicDecision({
      id: `decision:${cycleId}:${opportunity.domain}:${opportunity.id}`,
      cycleId,
      kind: "investment",
      opportunity,
      status: "recommended",
      reason: opportunity.reason,
    }),
    comparisonResult,
    diagnostic: comparisonResult
      ? `Selected ${opportunity.id} through strategic comparison.`
      : `Selected the only executable opportunity: ${opportunity.id}.`,
    ambiguityReasons: [],
    errors: [],
  };
}

function evaluateAll<TContext extends StrategicEvaluationContext>(
  context: TContext,
  evaluators: StrategicOpportunityEvaluator<TContext>[]
): StrategicEvaluationResult[] {
  return [...evaluators]
    .sort(compareEvaluators)
    .map((evaluator) => {
      try {
        return normalizeEvaluationResult(evaluator.evaluate(context), evaluator);
      } catch (error) {
        return createEvaluatorFailure(evaluator, error);
      }
    });
}

function normalizeEvaluationResult<TContext extends StrategicEvaluationContext>(
  result: StrategicEvaluationResult,
  evaluator: StrategicOpportunityEvaluator<TContext>
): StrategicEvaluationResult {
  return {
    evaluatorId: result.evaluatorId || evaluator.id,
    domain: result.domain,
    status: result.status,
    executableOpportunities: [...result.executableOpportunities].sort(compareOpportunities),
    theoreticalOpportunities: [...result.theoreticalOpportunities].sort(compareOpportunities),
    skippedReason: result.skippedReason,
    diagnostic: result.diagnostic,
    errors: [...result.errors],
  };
}

function createEvaluatorFailure<TContext extends StrategicEvaluationContext>(
  evaluator: StrategicOpportunityEvaluator<TContext>,
  error: unknown
): StrategicEvaluationResult {
  const message = error instanceof Error ? error.message : String(error);

  return {
    evaluatorId: evaluator.id,
    domain: evaluator.domain,
    status: "failed",
    executableOpportunities: [],
    theoreticalOpportunities: [],
    skippedReason: null,
    diagnostic: `Evaluator ${evaluator.id} failed.`,
    errors: [
      {
        evaluatorId: evaluator.id,
        domain: evaluator.domain,
        message,
      },
    ],
  };
}

function collectExecutableOpportunities(results: StrategicEvaluationResult[]): StrategicOpportunity[] {
  return results
    .flatMap((result) => result.executableOpportunities)
    .sort(compareOpportunities);
}

function collectErrors(results: StrategicEvaluationResult[]): StrategicEvaluationError[] {
  return results.flatMap((result) => result.errors);
}

function createAmbiguityReasons(opportunities: StrategicOpportunity[]): string[] {
  if (opportunities.length <= 1) {
    return [];
  }

  return opportunities.map(
    (opportunity) => `${opportunity.domain}:${opportunity.id} is executable.`
  );
}

function compareEvaluators<TContext extends StrategicEvaluationContext>(
  a: StrategicOpportunityEvaluator<TContext>,
  b: StrategicOpportunityEvaluator<TContext>
): number {
  const domainCompare = a.domain.localeCompare(b.domain);

  if (domainCompare !== 0) {
    return domainCompare;
  }

  return a.id.localeCompare(b.id);
}

function compareOpportunities(a: StrategicOpportunity, b: StrategicOpportunity): number {
  const domainCompare = a.domain.localeCompare(b.domain);

  if (domainCompare !== 0) {
    return domainCompare;
  }

  return a.id.localeCompare(b.id);
}

function createCycleId(context: StrategicEvaluationContext): string {
  return [
    "strategic-cycle",
    context.availableMoney,
    context.financialReserve,
    context.horizonSeconds,
    context.tacticalPhase ?? "none",
  ].join(":");
}
