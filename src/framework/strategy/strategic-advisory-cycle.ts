import type {
  StrategicEvaluationContext,
  StrategicGoal,
} from "./strategic-decision";
import type {
  StrategicDecisionCycleResult,
  StrategicDecisionEngine,
  StrategicOpportunityEvaluator,
} from "./strategic-evaluator";
import type {
  StrategicExecutionReadinessOptions,
  StrategicExecutionReadinessResult,
  StrategicExecutionReadinessSnapshot,
} from "./strategic-execution-readiness";
import type {
  StrategicObjectiveCycleResult,
} from "./strategic-objective-cycle";

export type StrategicAdvisoryCycleStatus =
  | "objective-unresolved"
  | "decision-unavailable"
  | "readiness-not-evaluated"
  | "ready"
  | "not-ready"
  | "cycle-failed";

export type StrategicAdvisoryCycleStage =
  | "objective"
  | "decision"
  | "readiness"
  | "complete";

export interface StrategicAdvisoryCycleError {
  readonly stage: StrategicAdvisoryCycleStage;
  readonly message: string;
}

export interface StrategicObjectiveCycleRunner<
  TSnapshot,
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> {
  run: (
    goal: StrategicGoal,
    snapshot: Readonly<TSnapshot>,
    baseContext: TContext
  ) => StrategicObjectiveCycleResult<TContext>;
}

export interface StrategicExecutionReadinessEvaluatorRunner<
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> {
  evaluate: (
    cycleResult: StrategicDecisionCycleResult<TContext>,
    snapshot: Readonly<StrategicExecutionReadinessSnapshot>,
    options?: StrategicExecutionReadinessOptions
  ) => StrategicExecutionReadinessResult;
}

export interface StrategicAdvisoryCycleInput<
  TSnapshot,
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> {
  readonly goal: StrategicGoal;
  readonly objectiveSnapshot: Readonly<TSnapshot>;
  readonly objectiveBaseContext: TContext;
  readonly objectiveCycle: StrategicObjectiveCycleRunner<TSnapshot, TContext>;
  readonly decisionEngine: StrategicDecisionEngine<TContext>;
  readonly opportunityEvaluators: readonly StrategicOpportunityEvaluator<TContext>[];
  readonly readinessEvaluator: StrategicExecutionReadinessEvaluatorRunner<TContext>;
  readonly readinessSnapshot?: Readonly<StrategicExecutionReadinessSnapshot>;
  readonly readinessOptions?: StrategicExecutionReadinessOptions;
}

export interface StrategicAdvisoryCycleResult<
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> {
  readonly status: StrategicAdvisoryCycleStatus;
  readonly goal: StrategicGoal;
  readonly stoppedAt: StrategicAdvisoryCycleStage;
  readonly objectiveResult: StrategicObjectiveCycleResult<TContext> | null;
  readonly decisionResult: StrategicDecisionCycleResult<TContext> | null;
  readonly readinessResult: StrategicExecutionReadinessResult | null;
  readonly warnings: readonly string[];
  readonly errors: readonly StrategicAdvisoryCycleError[];
  readonly explanation: string;
}

export class StrategicAdvisoryCycle<
  TSnapshot,
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> {
  run(input: StrategicAdvisoryCycleInput<TSnapshot, TContext>): StrategicAdvisoryCycleResult<TContext> {
    let objectiveResult: StrategicObjectiveCycleResult<TContext>;

    try {
      objectiveResult = input.objectiveCycle.run(
        input.goal,
        input.objectiveSnapshot,
        input.objectiveBaseContext
      );
    } catch (error) {
      return createResult({
        status: "cycle-failed",
        goal: input.goal,
        stoppedAt: "objective",
        objectiveResult: null,
        decisionResult: null,
        readinessResult: null,
        warnings: [],
        errors: [{ stage: "objective", message: formatError(error) }],
        explanation: `Strategic objective cycle failed: ${formatError(error)}`,
      });
    }

    if (objectiveResult.status !== "selected" || !objectiveResult.resolvedContext) {
      return createResult({
        status: "objective-unresolved",
        goal: input.goal,
        stoppedAt: "objective",
        objectiveResult,
        decisionResult: null,
        readinessResult: null,
        warnings: collectWarnings(objectiveResult, null, null),
        errors: [],
        explanation: `Strategic objective was not resolved: ${objectiveResult.explanation}`,
      });
    }

    let decisionResult: StrategicDecisionCycleResult<TContext>;

    try {
      decisionResult = input.decisionEngine.evaluate(
        objectiveResult.resolvedContext,
        [...input.opportunityEvaluators]
      );
    } catch (error) {
      return createResult({
        status: "cycle-failed",
        goal: input.goal,
        stoppedAt: "decision",
        objectiveResult,
        decisionResult: null,
        readinessResult: null,
        warnings: collectWarnings(objectiveResult, null, null),
        errors: [{ stage: "decision", message: formatError(error) }],
        explanation: `Strategic decision cycle failed: ${formatError(error)}`,
      });
    }

    if (decisionResult.status !== "selected" || !decisionResult.selectedDecision) {
      return createResult({
        status: "decision-unavailable",
        goal: input.goal,
        stoppedAt: "decision",
        objectiveResult,
        decisionResult,
        readinessResult: null,
        warnings: collectWarnings(objectiveResult, decisionResult, null),
        errors: [],
        explanation: `Strategic decision was not selected: ${decisionResult.diagnostic}`,
      });
    }

    if (!input.readinessSnapshot) {
      return createResult({
        status: "readiness-not-evaluated",
        goal: input.goal,
        stoppedAt: "readiness",
        objectiveResult,
        decisionResult,
        readinessResult: null,
        warnings: collectWarnings(objectiveResult, decisionResult, [
          "No readiness snapshot was supplied.",
        ]),
        errors: [],
        explanation: "Strategic decision was selected, but readiness was not evaluated because no snapshot was supplied.",
      });
    }

    let readinessResult: StrategicExecutionReadinessResult;

    try {
      readinessResult = input.readinessEvaluator.evaluate(
        decisionResult,
        input.readinessSnapshot,
        input.readinessOptions
      );
    } catch (error) {
      return createResult({
        status: "cycle-failed",
        goal: input.goal,
        stoppedAt: "readiness",
        objectiveResult,
        decisionResult,
        readinessResult: null,
        warnings: collectWarnings(objectiveResult, decisionResult, null),
        errors: [{ stage: "readiness", message: formatError(error) }],
        explanation: `Strategic readiness evaluation failed: ${formatError(error)}`,
      });
    }

    const status: StrategicAdvisoryCycleStatus = readinessResult.status === "ready"
      ? "ready"
      : "not-ready";

    return createResult({
      status,
      goal: input.goal,
      stoppedAt: status === "ready" ? "complete" : "readiness",
      objectiveResult,
      decisionResult,
      readinessResult,
      warnings: collectWarnings(objectiveResult, decisionResult, readinessResult.warnings),
      errors: [],
      explanation: status === "ready"
        ? "Strategic advisory cycle completed and the selected decision is ready."
        : `Strategic advisory cycle completed, but readiness is ${readinessResult.status}: ${readinessResult.explanation}`,
    });
  }
}

interface ResultInput<TContext extends StrategicEvaluationContext> {
  readonly status: StrategicAdvisoryCycleStatus;
  readonly goal: StrategicGoal;
  readonly stoppedAt: StrategicAdvisoryCycleStage;
  readonly objectiveResult: StrategicObjectiveCycleResult<TContext> | null;
  readonly decisionResult: StrategicDecisionCycleResult<TContext> | null;
  readonly readinessResult: StrategicExecutionReadinessResult | null;
  readonly warnings: readonly string[];
  readonly errors: readonly StrategicAdvisoryCycleError[];
  readonly explanation: string;
}

function createResult<TContext extends StrategicEvaluationContext>(
  input: ResultInput<TContext>
): StrategicAdvisoryCycleResult<TContext> {
  return Object.freeze({
    status: input.status,
    goal: input.goal,
    stoppedAt: input.stoppedAt,
    objectiveResult: input.objectiveResult,
    decisionResult: input.decisionResult,
    readinessResult: input.readinessResult,
    warnings: Object.freeze([...input.warnings]),
    errors: Object.freeze([...input.errors]),
    explanation: input.explanation,
  });
}

function collectWarnings<TContext extends StrategicEvaluationContext>(
  objectiveResult: StrategicObjectiveCycleResult<TContext>,
  decisionResult: StrategicDecisionCycleResult<TContext> | null,
  readinessWarnings: readonly string[] | null
): readonly string[] {
  return Object.freeze([
    ...objectiveResult.sourceWarnings,
    ...(decisionResult?.errors.map((error) => `${error.evaluatorId}: ${error.message}`) ?? []),
    ...(readinessWarnings ?? []),
  ]);
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
