import type {
  StrategicEvaluationContext,
  StrategicGoal,
  StrategicObjective,
} from "./strategic-decision";

export type StrategicObjectiveNecessity =
  | "mandatory"
  | "progression"
  | "supporting"
  | "optional";

export type StrategicObjectiveCandidateStatus =
  | "eligible"
  | "blocked"
  | "completed"
  | "not-applicable";

export interface StrategicObjectiveCandidate {
  readonly id: string;
  readonly objective: StrategicObjective;
  readonly goal: StrategicGoal;
  readonly status: StrategicObjectiveCandidateStatus;
  readonly necessity: StrategicObjectiveNecessity;
  readonly prerequisiteIds: readonly string[];
  readonly relevantRunStates?: readonly string[];
  readonly blockingConditions: readonly string[];
  readonly source: string;
  readonly evidence: readonly string[];
  readonly explanation: string;
}

export type StrategicObjectiveResolutionStatus =
  | "selected"
  | "no-objective"
  | "ambiguous"
  | "goal-completed"
  | "resolution-failed";

export type StrategicObjectiveResolutionCriterion =
  | "goal"
  | "status"
  | "necessity"
  | "prerequisites"
  | "run-state";

export interface StrategicObjectiveCandidateExclusion {
  readonly candidate: StrategicObjectiveCandidate;
  readonly reason: string;
}

export interface StrategicObjectiveResolutionSnapshot {
  readonly criterion: StrategicObjectiveResolutionCriterion;
  readonly candidateIds: readonly string[];
  readonly explanation: string;
}

export interface StrategicObjectiveResolution {
  readonly goal: StrategicGoal;
  readonly status: StrategicObjectiveResolutionStatus;
  readonly candidates: readonly StrategicObjectiveCandidate[];
  readonly eligibleCandidates: readonly StrategicObjectiveCandidate[];
  readonly remainingCandidates: readonly StrategicObjectiveCandidate[];
  readonly excludedCandidates: readonly StrategicObjectiveCandidateExclusion[];
  readonly selectedCandidate: StrategicObjectiveCandidate | null;
  readonly selectedObjective: StrategicObjective | null;
  readonly candidateSnapshots: readonly StrategicObjectiveResolutionSnapshot[];
  readonly appliedCriteria: readonly string[];
  readonly skippedCriteria: readonly string[];
  readonly ambiguityReason: string | null;
  readonly diagnostic: string;
  readonly errors: readonly string[];
}

export interface StrategicObjectiveResolver<
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> {
  resolve: (
    goal: StrategicGoal,
    context: TContext,
    candidates: readonly StrategicObjectiveCandidate[]
  ) => StrategicObjectiveResolution;
}

export interface StrategicObjectiveCandidateSource<TSnapshot> {
  getCandidates: (
    goal: StrategicGoal,
    snapshot: Readonly<TSnapshot>
  ) => readonly StrategicObjectiveCandidate[] | StrategicObjectiveCandidateSourceResult;
}

export interface StrategicObjectiveCandidateSourceResult {
  readonly source: string;
  readonly candidates: readonly StrategicObjectiveCandidate[];
  readonly warnings?: readonly string[];
  readonly diagnostics?: readonly string[];
  readonly unavailableFacts?: readonly string[];
  readonly explanation?: string;
}

export type ResolvedStrategicEvaluationContext<
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> = Readonly<TContext & {
  strategicGoal: StrategicGoal;
  activeObjective: StrategicObjective;
}>;

export function createResolvedStrategicEvaluationContext<
  TContext extends StrategicEvaluationContext
>(
  context: TContext,
  resolution: StrategicObjectiveResolution
): ResolvedStrategicEvaluationContext<TContext> {
  if (
    resolution.status !== "selected" ||
    !resolution.selectedObjective
  ) {
    throw new Error("A resolved strategic context requires a selected objective.");
  }

  return Object.freeze({
    ...context,
    strategicGoal: resolution.goal,
    activeObjective: resolution.selectedObjective,
  }) as ResolvedStrategicEvaluationContext<TContext>;
}
