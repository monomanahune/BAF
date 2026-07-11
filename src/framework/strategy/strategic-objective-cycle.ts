import type {
  StrategicEvaluationContext,
  StrategicGoal,
} from "./strategic-decision";
import {
  createResolvedStrategicEvaluationContext,
  type ResolvedStrategicEvaluationContext,
  type StrategicObjectiveCandidate,
  type StrategicObjectiveCandidateSource,
  type StrategicObjectiveCandidateSourceResult,
  type StrategicObjectiveResolution,
  type StrategicObjectiveResolver,
} from "./strategic-objective";

export type StrategicObjectiveCycleStatus =
  | "selected"
  | "no-objective"
  | "ambiguous"
  | "goal-completed"
  | "source-failed"
  | "resolution-failed";

export type StrategicObjectiveCycleErrorStage =
  | "source"
  | "resolver"
  | "context";

export interface StrategicObjectiveCycleError {
  readonly stage: StrategicObjectiveCycleErrorStage;
  readonly message: string;
}

export type StrategicObjectiveCycleSnapshotMetadata =
  Readonly<Record<string, string | number | boolean | null>>;

export interface StrategicObjectiveCycleResult<
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> {
  readonly cycleId: string;
  readonly status: StrategicObjectiveCycleStatus;
  readonly goal: StrategicGoal;
  readonly sourceId: string;
  readonly snapshotMetadata: StrategicObjectiveCycleSnapshotMetadata;
  readonly candidates: readonly StrategicObjectiveCandidate[];
  readonly sourceWarnings: readonly string[];
  readonly sourceDiagnostics: readonly string[];
  readonly unavailableFacts: readonly string[];
  readonly sourceExplanation: string | null;
  readonly resolution: StrategicObjectiveResolution | null;
  readonly resolvedContext: ResolvedStrategicEvaluationContext<TContext> | null;
  readonly errors: readonly StrategicObjectiveCycleError[];
  readonly explanation: string;
}

export interface StrategicObjectiveCycleOptions<
  TSnapshot,
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> {
  readonly sourceId: string;
  readonly candidateSource: StrategicObjectiveCandidateSource<TSnapshot>;
  readonly resolver: StrategicObjectiveResolver<TContext>;
  readonly snapshotMetadata?: (
    snapshot: Readonly<TSnapshot>
  ) => StrategicObjectiveCycleSnapshotMetadata;
}

export class StrategicObjectiveCycle<
  TSnapshot,
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> {
  private readonly sourceId: string;
  private readonly candidateSource: StrategicObjectiveCandidateSource<TSnapshot>;
  private readonly resolver: StrategicObjectiveResolver<TContext>;
  private readonly snapshotMetadata: (
    snapshot: Readonly<TSnapshot>
  ) => StrategicObjectiveCycleSnapshotMetadata;

  constructor(options: StrategicObjectiveCycleOptions<TSnapshot, TContext>) {
    this.sourceId = options.sourceId;
    this.candidateSource = options.candidateSource;
    this.resolver = options.resolver;
    this.snapshotMetadata = options.snapshotMetadata ?? createDefaultSnapshotMetadata;
  }

  run(
    goal: StrategicGoal,
    snapshot: Readonly<TSnapshot>,
    baseContext: TContext
  ): StrategicObjectiveCycleResult<TContext> {
    const cycleId = createCycleId(goal, this.sourceId, baseContext);
    const snapshotMetadata = freezeRecord(this.snapshotMetadata(snapshot));

    let sourceResult: NormalizedSourceResult;
    try {
      sourceResult = normalizeSourceResult(
        this.sourceId,
        this.candidateSource.getCandidates(goal, snapshot)
      );
    } catch (error) {
      const message = formatError(error);
      return createResult({
        cycleId,
        status: "source-failed",
        goal,
        sourceId: this.sourceId,
        snapshotMetadata,
        candidates: [],
        sourceWarnings: [],
        sourceDiagnostics: [],
        unavailableFacts: [],
        sourceExplanation: null,
        resolution: null,
        resolvedContext: null,
        errors: [{ stage: "source", message }],
        explanation: `Objective candidate source ${this.sourceId} failed: ${message}`,
      });
    }

    let resolution: StrategicObjectiveResolution;
    try {
      resolution = this.resolver.resolve(goal, baseContext, sourceResult.candidates);
    } catch (error) {
      const message = formatError(error);
      return createResult({
        cycleId,
        status: "resolution-failed",
        goal,
        sourceId: sourceResult.source,
        snapshotMetadata,
        candidates: sourceResult.candidates,
        sourceWarnings: sourceResult.warnings,
        sourceDiagnostics: sourceResult.diagnostics,
        unavailableFacts: sourceResult.unavailableFacts,
        sourceExplanation: sourceResult.explanation,
        resolution: null,
        resolvedContext: null,
        errors: [{ stage: "resolver", message }],
        explanation: `Strategic objective resolver failed: ${message}`,
      });
    }

    if (resolution.status === "selected") {
      try {
        return createResult({
          cycleId,
          status: "selected",
          goal,
          sourceId: sourceResult.source,
          snapshotMetadata,
          candidates: sourceResult.candidates,
          sourceWarnings: sourceResult.warnings,
          sourceDiagnostics: sourceResult.diagnostics,
          unavailableFacts: sourceResult.unavailableFacts,
          sourceExplanation: sourceResult.explanation,
          resolution,
          resolvedContext: createResolvedStrategicEvaluationContext(baseContext, resolution),
          errors: [],
          explanation: `Selected strategic objective ${resolution.selectedObjective}.`,
        });
      } catch (error) {
        const message = formatError(error);
        return createResult({
          cycleId,
          status: "resolution-failed",
          goal,
          sourceId: sourceResult.source,
          snapshotMetadata,
          candidates: sourceResult.candidates,
          sourceWarnings: sourceResult.warnings,
          sourceDiagnostics: sourceResult.diagnostics,
          unavailableFacts: sourceResult.unavailableFacts,
          sourceExplanation: sourceResult.explanation,
          resolution,
          resolvedContext: null,
          errors: [{ stage: "context", message }],
          explanation: `Resolved context construction failed: ${message}`,
        });
      }
    }

    return createResult({
      cycleId,
      status: mapResolutionStatus(resolution.status),
      goal,
      sourceId: sourceResult.source,
      snapshotMetadata,
      candidates: sourceResult.candidates,
      sourceWarnings: sourceResult.warnings,
      sourceDiagnostics: sourceResult.diagnostics,
      unavailableFacts: sourceResult.unavailableFacts,
      sourceExplanation: sourceResult.explanation,
      resolution,
      resolvedContext: null,
      errors: resolution.errors.map((message) => ({
        stage: "resolver" as const,
        message,
      })),
      explanation: resolution.diagnostic,
    });
  }
}

interface NormalizedSourceResult {
  readonly source: string;
  readonly candidates: readonly StrategicObjectiveCandidate[];
  readonly warnings: readonly string[];
  readonly diagnostics: readonly string[];
  readonly unavailableFacts: readonly string[];
  readonly explanation: string | null;
}

interface ResultInput<TContext extends StrategicEvaluationContext> {
  readonly cycleId: string;
  readonly status: StrategicObjectiveCycleStatus;
  readonly goal: StrategicGoal;
  readonly sourceId: string;
  readonly snapshotMetadata: StrategicObjectiveCycleSnapshotMetadata;
  readonly candidates: readonly StrategicObjectiveCandidate[];
  readonly sourceWarnings: readonly string[];
  readonly sourceDiagnostics: readonly string[];
  readonly unavailableFacts: readonly string[];
  readonly sourceExplanation: string | null;
  readonly resolution: StrategicObjectiveResolution | null;
  readonly resolvedContext: ResolvedStrategicEvaluationContext<TContext> | null;
  readonly errors: readonly StrategicObjectiveCycleError[];
  readonly explanation: string;
}

function normalizeSourceResult(
  fallbackSource: string,
  result: readonly StrategicObjectiveCandidate[] | StrategicObjectiveCandidateSourceResult
): NormalizedSourceResult {
  if (isCandidateArray(result)) {
    return freezeSourceResult({
      source: fallbackSource,
      candidates: result,
      warnings: [],
      diagnostics: [],
      unavailableFacts: [],
      explanation: null,
    });
  }

  return freezeSourceResult({
    source: result.source || fallbackSource,
    candidates: result.candidates,
    warnings: result.warnings ?? [],
    diagnostics: result.diagnostics ?? [],
    unavailableFacts: result.unavailableFacts ?? [],
    explanation: result.explanation ?? null,
  });
}

function isCandidateArray(
  result: readonly StrategicObjectiveCandidate[] | StrategicObjectiveCandidateSourceResult
): result is readonly StrategicObjectiveCandidate[] {
  return Array.isArray(result);
}

function freezeSourceResult(input: NormalizedSourceResult): NormalizedSourceResult {
  return Object.freeze({
    source: input.source,
    candidates: Object.freeze([...input.candidates]),
    warnings: Object.freeze([...input.warnings]),
    diagnostics: Object.freeze([...input.diagnostics]),
    unavailableFacts: Object.freeze([...input.unavailableFacts]),
    explanation: input.explanation,
  });
}

function createResult<TContext extends StrategicEvaluationContext>(
  input: ResultInput<TContext>
): StrategicObjectiveCycleResult<TContext> {
  return Object.freeze({
    cycleId: input.cycleId,
    status: input.status,
    goal: input.goal,
    sourceId: input.sourceId,
    snapshotMetadata: input.snapshotMetadata,
    candidates: Object.freeze([...input.candidates]),
    sourceWarnings: Object.freeze([...input.sourceWarnings]),
    sourceDiagnostics: Object.freeze([...input.sourceDiagnostics]),
    unavailableFacts: Object.freeze([...input.unavailableFacts]),
    sourceExplanation: input.sourceExplanation,
    resolution: input.resolution,
    resolvedContext: input.resolvedContext,
    errors: Object.freeze([...input.errors]),
    explanation: input.explanation,
  });
}

function mapResolutionStatus(
  status: StrategicObjectiveResolution["status"]
): StrategicObjectiveCycleStatus {
  if (status === "resolution-failed") {
    return "resolution-failed";
  }

  return status;
}

function createCycleId(
  goal: StrategicGoal,
  sourceId: string,
  context: StrategicEvaluationContext
): string {
  return [
    "objective",
    sanitize(goal),
    sanitize(sourceId),
    sanitize(context.tacticalPhase ?? "none"),
    sanitize(context.activeObjective ?? "none"),
  ].join(":");
}

function createDefaultSnapshotMetadata<TSnapshot>(
  snapshot: Readonly<TSnapshot>
): StrategicObjectiveCycleSnapshotMetadata {
  if (!snapshot || typeof snapshot !== "object") {
    return Object.freeze({});
  }

  const metadata: Record<string, string | number | boolean | null> = {};

  for (const [key, value] of Object.entries(snapshot as Record<string, unknown>).sort()) {
    if (
      value === null ||
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      metadata[key] = value;
    }
  }

  return freezeRecord(metadata);
}

function freezeRecord(
  record: StrategicObjectiveCycleSnapshotMetadata
): StrategicObjectiveCycleSnapshotMetadata {
  return Object.freeze({ ...record });
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sanitize(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-|-$/g, "") || "none";
}
