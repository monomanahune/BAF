import type {
  StrategicEvaluationContext,
  StrategicGoal,
} from "./strategic-decision";
import type {
  StrategicObjectiveCandidate,
  StrategicObjectiveCandidateExclusion,
  StrategicObjectiveNecessity,
  StrategicObjectiveResolution,
  StrategicObjectiveResolutionSnapshot,
  StrategicObjectiveResolver,
} from "./strategic-objective";

const NECESSITY_ORDER: readonly StrategicObjectiveNecessity[] = [
  "mandatory",
  "progression",
  "supporting",
  "optional",
];

export class LexicographicStrategicObjectiveResolver<
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> implements StrategicObjectiveResolver<TContext> {
  resolve(
    goal: StrategicGoal,
    context: TContext,
    inputCandidates: readonly StrategicObjectiveCandidate[]
  ): StrategicObjectiveResolution {
    const candidates = [...inputCandidates].sort(compareCandidates);
    const snapshots: StrategicObjectiveResolutionSnapshot[] = [];
    const appliedCriteria: string[] = [];
    const skippedCriteria: string[] = [];
    const excludedCandidates: StrategicObjectiveCandidateExclusion[] = [];

    const validationErrors = validateInput(goal, context, candidates);
    if (validationErrors.length > 0) {
      return createResolution({
        goal,
        status: "resolution-failed",
        candidates,
        eligibleCandidates: [],
        remainingCandidates: [],
        excludedCandidates,
        snapshots,
        appliedCriteria,
        skippedCriteria,
        ambiguityReason: null,
        diagnostic: "Strategic objective resolution failed input validation.",
        errors: validationErrors,
      });
    }

    const goalCandidates = candidates.filter((candidate) => {
      if (candidate.goal === goal) {
        return true;
      }

      excludedCandidates.push({
        candidate,
        reason: `Candidate belongs to goal ${candidate.goal}, not active goal ${goal}.`,
      });
      return false;
    });
    appliedCriteria.push(`goal: retained ${goalCandidates.length} candidate(s) for ${goal}`);
    snapshots.push(createSnapshot("goal", goalCandidates, `Retained candidates for ${goal}.`));

    if (
      goalCandidates.length > 0 &&
      goalCandidates.every((candidate) => candidate.status === "completed")
    ) {
      for (const candidate of goalCandidates) {
        excludedCandidates.push({ candidate, reason: "Candidate is completed." });
      }

      return createResolution({
        goal,
        status: "goal-completed",
        candidates,
        eligibleCandidates: [],
        remainingCandidates: [],
        excludedCandidates,
        snapshots: [
          ...snapshots,
          createSnapshot("status", [], "All candidates for the active goal are completed."),
        ],
        appliedCriteria: [...appliedCriteria, "status: all active-goal candidates are completed"],
        skippedCriteria,
        ambiguityReason: null,
        diagnostic: `All declared candidates for strategic goal ${goal} are completed.`,
        errors: [],
      });
    }

    const eligibleCandidates = goalCandidates.filter((candidate) => {
      if (candidate.status === "eligible") {
        return true;
      }

      excludedCandidates.push({
        candidate,
        reason: createStatusExclusionReason(candidate),
      });
      return false;
    });
    appliedCriteria.push(`status: retained ${eligibleCandidates.length} eligible candidate(s)`);
    snapshots.push(createSnapshot("status", eligibleCandidates, "Excluded non-eligible candidates."));

    if (eligibleCandidates.length === 0) {
      return createResolution({
        goal,
        status: "no-objective",
        candidates,
        eligibleCandidates,
        remainingCandidates: [],
        excludedCandidates,
        snapshots,
        appliedCriteria,
        skippedCriteria,
        ambiguityReason: null,
        diagnostic: `No eligible strategic objective is available for goal ${goal}.`,
        errors: [],
      });
    }

    let remainingCandidates = applyNecessityCriterion(
      eligibleCandidates,
      snapshots,
      appliedCriteria
    );

    const prerequisiteCycle = findPrerequisiteCycle(remainingCandidates);
    if (prerequisiteCycle) {
      const cycleDescription = prerequisiteCycle.join(" -> ");
      return createResolution({
        goal,
        status: "resolution-failed",
        candidates,
        eligibleCandidates,
        remainingCandidates,
        excludedCandidates,
        snapshots,
        appliedCriteria,
        skippedCriteria,
        ambiguityReason: `Prerequisite cycle detected: ${cycleDescription}.`,
        diagnostic: "Strategic objective resolution stopped because explicit prerequisites contain a cycle.",
        errors: [`Prerequisite cycle detected: ${cycleDescription}.`],
      });
    }

    if (remainingCandidates.length === 1) {
      return createSelectedResolution(
        goal,
        candidates,
        eligibleCandidates,
        remainingCandidates,
        excludedCandidates,
        snapshots,
        appliedCriteria,
        skippedCriteria,
        "necessity"
      );
    }

    remainingCandidates = applyPrerequisiteCriterion(
      remainingCandidates,
      snapshots,
      appliedCriteria,
      skippedCriteria
    );
    if (remainingCandidates.length === 1) {
      return createSelectedResolution(
        goal,
        candidates,
        eligibleCandidates,
        remainingCandidates,
        excludedCandidates,
        snapshots,
        appliedCriteria,
        skippedCriteria,
        "explicit prerequisites"
      );
    }

    remainingCandidates = applyRunStateCriterion(
      context.tacticalPhase,
      remainingCandidates,
      snapshots,
      appliedCriteria,
      skippedCriteria
    );
    if (remainingCandidates.length === 1) {
      return createSelectedResolution(
        goal,
        candidates,
        eligibleCandidates,
        remainingCandidates,
        excludedCandidates,
        snapshots,
        appliedCriteria,
        skippedCriteria,
        "run-state relevance"
      );
    }

    const ambiguityReason = `No resolution criterion produced a unique objective among ${remainingCandidates.length} candidates.`;
    return createResolution({
      goal,
      status: "ambiguous",
      candidates,
      eligibleCandidates,
      remainingCandidates,
      excludedCandidates,
      snapshots,
      appliedCriteria,
      skippedCriteria,
      ambiguityReason,
      diagnostic: "Strategic objective resolution abstained because the remaining candidates are equivalent.",
      errors: [],
    });
  }
}

function validateInput(
  goal: StrategicGoal,
  context: StrategicEvaluationContext,
  candidates: readonly StrategicObjectiveCandidate[]
): string[] {
  const errors: string[] = [];
  const duplicateIds = candidates
    .map((candidate) => candidate.id)
    .filter((id, index, ids) => ids.indexOf(id) !== index)
    .filter((id, index, ids) => ids.indexOf(id) === index)
    .sort();

  if (context.strategicGoal && context.strategicGoal !== goal) {
    errors.push(
      `Context goal ${context.strategicGoal} does not match requested goal ${goal}.`
    );
  }

  if (duplicateIds.length > 0) {
    errors.push(`Duplicate candidate ids: ${duplicateIds.join(", ")}.`);
  }

  return errors;
}

function applyNecessityCriterion(
  candidates: readonly StrategicObjectiveCandidate[],
  snapshots: StrategicObjectiveResolutionSnapshot[],
  appliedCriteria: string[]
): StrategicObjectiveCandidate[] {
  const bestNecessity = NECESSITY_ORDER.find((necessity) =>
    candidates.some((candidate) => candidate.necessity === necessity)
  );
  const filtered = bestNecessity
    ? candidates.filter((candidate) => candidate.necessity === bestNecessity)
    : [...candidates];

  appliedCriteria.push(`necessity: retained ${bestNecessity ?? "unknown"}`);
  snapshots.push(
    createSnapshot(
      "necessity",
      filtered,
      bestNecessity
        ? `Retained ${bestNecessity} candidates.`
        : "No supported necessity was available."
    )
  );
  return filtered;
}

function applyPrerequisiteCriterion(
  candidates: readonly StrategicObjectiveCandidate[],
  snapshots: StrategicObjectiveResolutionSnapshot[],
  appliedCriteria: string[],
  skippedCriteria: string[]
): StrategicObjectiveCandidate[] {
  const candidateIds = new Set(candidates.map((candidate) => candidate.id));
  const roots = candidates.filter(
    (candidate) =>
      !candidate.prerequisiteIds.some((prerequisiteId) => candidateIds.has(prerequisiteId))
  );
  const hasRelationship = roots.length < candidates.length;

  if (!hasRelationship) {
    skippedCriteria.push("prerequisites: no explicit relationship exists between remaining candidates");
    snapshots.push(createSnapshot("prerequisites", candidates, "No explicit prerequisite relationship was applicable."));
    return [...candidates];
  }

  appliedCriteria.push("prerequisites: retained explicit prerequisite roots");
  snapshots.push(createSnapshot("prerequisites", roots, "Retained candidates that must precede another remaining candidate."));
  return roots;
}

function applyRunStateCriterion(
  tacticalPhase: string | undefined,
  candidates: readonly StrategicObjectiveCandidate[],
  snapshots: StrategicObjectiveResolutionSnapshot[],
  appliedCriteria: string[],
  skippedCriteria: string[]
): StrategicObjectiveCandidate[] {
  if (!tacticalPhase) {
    skippedCriteria.push("run-state: no current tactical phase was provided");
    snapshots.push(createSnapshot("run-state", candidates, "Run-state relevance was unavailable."));
    return [...candidates];
  }

  const relevant = candidates.filter((candidate) =>
    candidate.relevantRunStates?.includes(tacticalPhase)
  );

  if (relevant.length === 0) {
    skippedCriteria.push(`run-state: no candidate declares relevance for ${tacticalPhase}`);
    snapshots.push(createSnapshot("run-state", candidates, `No candidate was relevant to ${tacticalPhase}.`));
    return [...candidates];
  }

  if (relevant.length === candidates.length) {
    skippedCriteria.push(`run-state: all candidates declare relevance for ${tacticalPhase}`);
    snapshots.push(createSnapshot("run-state", candidates, `All candidates were relevant to ${tacticalPhase}.`));
    return [...candidates];
  }

  appliedCriteria.push(`run-state: retained candidates relevant to ${tacticalPhase}`);
  snapshots.push(createSnapshot("run-state", relevant, `Retained candidates relevant to ${tacticalPhase}.`));
  return relevant;
}

function findPrerequisiteCycle(
  candidates: readonly StrategicObjectiveCandidate[]
): string[] | null {
  const candidatesById = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const path: string[] = [];

  const visit = (candidateId: string): string[] | null => {
    if (visiting.has(candidateId)) {
      const cycleStart = path.indexOf(candidateId);
      return [...path.slice(cycleStart), candidateId];
    }

    if (visited.has(candidateId)) {
      return null;
    }

    visiting.add(candidateId);
    path.push(candidateId);
    const candidate = candidatesById.get(candidateId);
    const prerequisites = (candidate?.prerequisiteIds ?? [])
      .filter((prerequisiteId) => candidatesById.has(prerequisiteId))
      .sort();

    for (const prerequisiteId of prerequisites) {
      const cycle = visit(prerequisiteId);
      if (cycle) {
        return cycle;
      }
    }

    path.pop();
    visiting.delete(candidateId);
    visited.add(candidateId);
    return null;
  };

  for (const candidate of candidates) {
    const cycle = visit(candidate.id);
    if (cycle) {
      return cycle;
    }
  }

  return null;
}

function createSelectedResolution(
  goal: StrategicGoal,
  candidates: readonly StrategicObjectiveCandidate[],
  eligibleCandidates: readonly StrategicObjectiveCandidate[],
  remainingCandidates: readonly StrategicObjectiveCandidate[],
  excludedCandidates: readonly StrategicObjectiveCandidateExclusion[],
  snapshots: readonly StrategicObjectiveResolutionSnapshot[],
  appliedCriteria: readonly string[],
  skippedCriteria: readonly string[],
  selectedBy: string
): StrategicObjectiveResolution {
  const selectedCandidate = remainingCandidates[0];

  return createResolution({
    goal,
    status: "selected",
    candidates,
    eligibleCandidates,
    remainingCandidates,
    excludedCandidates,
    snapshots,
    appliedCriteria,
    skippedCriteria,
    selectedCandidate,
    ambiguityReason: null,
    diagnostic: `Selected ${selectedCandidate.id} through ${selectedBy}.`,
    errors: [],
  });
}

interface ResolutionInput {
  goal: StrategicGoal;
  status: StrategicObjectiveResolution["status"];
  candidates: readonly StrategicObjectiveCandidate[];
  eligibleCandidates: readonly StrategicObjectiveCandidate[];
  remainingCandidates: readonly StrategicObjectiveCandidate[];
  excludedCandidates: readonly StrategicObjectiveCandidateExclusion[];
  snapshots: readonly StrategicObjectiveResolutionSnapshot[];
  appliedCriteria: readonly string[];
  skippedCriteria: readonly string[];
  selectedCandidate?: StrategicObjectiveCandidate | null;
  ambiguityReason: string | null;
  diagnostic: string;
  errors: readonly string[];
}

function createResolution(input: ResolutionInput): StrategicObjectiveResolution {
  const selectedCandidate = input.selectedCandidate ?? null;

  return Object.freeze({
    goal: input.goal,
    status: input.status,
    candidates: Object.freeze([...input.candidates]),
    eligibleCandidates: Object.freeze([...input.eligibleCandidates]),
    remainingCandidates: Object.freeze([...input.remainingCandidates]),
    excludedCandidates: Object.freeze([...input.excludedCandidates]),
    selectedCandidate,
    selectedObjective: selectedCandidate?.objective ?? null,
    candidateSnapshots: Object.freeze([...input.snapshots]),
    appliedCriteria: Object.freeze([...input.appliedCriteria]),
    skippedCriteria: Object.freeze([...input.skippedCriteria]),
    ambiguityReason: input.ambiguityReason,
    diagnostic: input.diagnostic,
    errors: Object.freeze([...input.errors]),
  });
}

function createSnapshot(
  criterion: StrategicObjectiveResolutionSnapshot["criterion"],
  candidates: readonly StrategicObjectiveCandidate[],
  explanation: string
): StrategicObjectiveResolutionSnapshot {
  return {
    criterion,
    candidateIds: candidates.map((candidate) => candidate.id).sort(),
    explanation,
  };
}

function createStatusExclusionReason(candidate: StrategicObjectiveCandidate): string {
  if (candidate.status === "blocked") {
    const conditions = candidate.blockingConditions.length > 0
      ? `: ${candidate.blockingConditions.join("; ")}`
      : "";
    return `Candidate is blocked${conditions}.`;
  }

  if (candidate.status === "completed") {
    return "Candidate is completed.";
  }

  return "Candidate is not applicable.";
}

function compareCandidates(
  a: StrategicObjectiveCandidate,
  b: StrategicObjectiveCandidate
): number {
  return a.id.localeCompare(b.id);
}
