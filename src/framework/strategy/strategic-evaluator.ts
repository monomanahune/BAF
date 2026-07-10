import type {
  StrategicDecision,
  StrategicDomain,
  StrategicEvaluationContext,
  StrategicOpportunity,
} from "./strategic-decision";
import type { StrategicComparisonResult } from "./strategic-comparison";

export type StrategicEvaluationStatus =
  | "completed"
  | "no-opportunity"
  | "skipped"
  | "failed";

export type StrategicDecisionCycleStatus =
  | "selected"
  | "no-opportunity"
  | "ambiguous"
  | "evaluation-failed";

export interface StrategicEvaluationError {
  evaluatorId: string;
  domain: StrategicDomain;
  message: string;
}

export interface StrategicEvaluationResult {
  evaluatorId: string;
  domain: StrategicDomain;
  status: StrategicEvaluationStatus;
  executableOpportunities: StrategicOpportunity[];
  theoreticalOpportunities: StrategicOpportunity[];
  skippedReason: string | null;
  diagnostic: string;
  errors: StrategicEvaluationError[];
}

export interface StrategicDecisionCycleResult<
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> {
  cycleId: string;
  status: StrategicDecisionCycleStatus;
  context: TContext;
  evaluatorResults: StrategicEvaluationResult[];
  executableOpportunityCount: number;
  selectedDecision: StrategicDecision | null;
  comparisonResult: StrategicComparisonResult | null;
  diagnostic: string;
  ambiguityReasons: string[];
  errors: StrategicEvaluationError[];
}

export interface StrategicOpportunityEvaluator<
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> {
  id: string;
  domain: StrategicDomain;
  evaluate: (context: TContext) => StrategicEvaluationResult;
}

export interface StrategicDecisionEngine<
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> {
  evaluate: (
    context: TContext,
    evaluators: StrategicOpportunityEvaluator<TContext>[]
  ) => StrategicDecisionCycleResult<TContext>;
}
