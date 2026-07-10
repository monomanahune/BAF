import type {
  StrategicDecision,
  StrategicDomain,
  StrategicEvaluationContext,
  StrategicOpportunity,
} from "./strategic-decision";

export interface StrategicOpportunityEvaluator<
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> {
  id: string;
  domain: StrategicDomain;
  evaluateOpportunities: (context: TContext) => StrategicOpportunity[];
}

export interface StrategicDecisionEvaluation<
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> {
  context: TContext;
  opportunities: StrategicOpportunity[];
  decisions: StrategicDecision[];
  recommendedDecision: StrategicDecision | null;
}

export interface StrategicDecisionEngine<
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> {
  evaluate: (
    context: TContext,
    evaluators: StrategicOpportunityEvaluator<TContext>[]
  ) => StrategicDecisionEvaluation<TContext>;
}
