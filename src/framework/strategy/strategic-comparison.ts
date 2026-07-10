import type {
  StrategicClass,
  StrategicEfficiencyMetric,
  StrategicEvaluationContext,
  StrategicObjective,
  StrategicOpportunity,
} from "./strategic-decision";

export type StrategicComparisonStatus =
  | "selected"
  | "ambiguous"
  | "no-eligible-opportunity";

export type StrategicComparisonCriterion =
  | "strategic-class"
  | "active-objective"
  | "eta-reduction"
  | "efficiency-metric";

export interface StrategicComparisonCandidateSnapshot {
  criterion: StrategicComparisonCriterion;
  opportunityIds: string[];
  explanation: string;
}

export interface StrategicComparisonResult {
  status: StrategicComparisonStatus;
  inputOpportunityCount: number;
  eligibleOpportunityCount: number;
  selectedOpportunity: StrategicOpportunity | null;
  candidatesByCriterion: StrategicComparisonCandidateSnapshot[];
  appliedCriteria: string[];
  skippedCriteria: string[];
  ambiguityReason: string | null;
  diagnostic: string;
}

export interface StrategicComparisonPolicy<
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> {
  compare: (
    context: TContext,
    opportunities: StrategicOpportunity[]
  ) => StrategicComparisonResult;
}

const STRATEGIC_CLASS_ORDER: StrategicClass[] = [
  "required",
  "progression",
  "investment",
  "optimization",
  "optional",
];

export class LexicographicStrategicComparisonPolicy<
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> implements StrategicComparisonPolicy<TContext> {
  compare(
    context: TContext,
    opportunities: StrategicOpportunity[]
  ): StrategicComparisonResult {
    let candidates = [...opportunities];
    const snapshots: StrategicComparisonCandidateSnapshot[] = [];
    const appliedCriteria: string[] = [];
    const skippedCriteria: string[] = [];

    if (candidates.length === 0) {
      return {
        status: "no-eligible-opportunity",
        inputOpportunityCount: opportunities.length,
        eligibleOpportunityCount: 0,
        selectedOpportunity: null,
        candidatesByCriterion: [],
        appliedCriteria: [],
        skippedCriteria: ["no executable opportunities were provided"],
        ambiguityReason: null,
        diagnostic: "No executable strategic opportunity was provided to the comparison policy.",
      };
    }

    candidates = applyStrategicClassCriterion(
      candidates,
      snapshots,
      appliedCriteria,
      skippedCriteria
    );
    const classResult = selectIfUnique(candidates, opportunities.length, snapshots, appliedCriteria, skippedCriteria);
    if (classResult) return classResult;

    candidates = applyActiveObjectiveCriterion(
      context.activeObjective,
      candidates,
      snapshots,
      appliedCriteria,
      skippedCriteria
    );
    const objectiveResult = selectIfUnique(candidates, opportunities.length, snapshots, appliedCriteria, skippedCriteria);
    if (objectiveResult) return objectiveResult;

    candidates = applyEtaCriterion(
      candidates,
      snapshots,
      appliedCriteria,
      skippedCriteria
    );
    const etaResult = selectIfUnique(candidates, opportunities.length, snapshots, appliedCriteria, skippedCriteria);
    if (etaResult) return etaResult;

    candidates = applyEfficiencyCriterion(
      candidates,
      snapshots,
      appliedCriteria,
      skippedCriteria
    );
    const efficiencyResult = selectIfUnique(
      candidates,
      opportunities.length,
      snapshots,
      appliedCriteria,
      skippedCriteria
    );
    if (efficiencyResult) return efficiencyResult;

    return {
      status: "ambiguous",
      inputOpportunityCount: opportunities.length,
      eligibleOpportunityCount: candidates.length,
      selectedOpportunity: null,
      candidatesByCriterion: snapshots,
      appliedCriteria,
      skippedCriteria,
      ambiguityReason: `No lexicographic criterion produced a unique winner among ${candidates.length} candidates.`,
      diagnostic: "Strategic comparison abstained because the remaining opportunities are not reliably distinguishable.",
    };
  }
}

function applyStrategicClassCriterion(
  candidates: StrategicOpportunity[],
  snapshots: StrategicComparisonCandidateSnapshot[],
  appliedCriteria: string[],
  skippedCriteria: string[]
): StrategicOpportunity[] {
  const candidatesWithClass = candidates.filter((candidate) => candidate.strategicClass);

  if (candidatesWithClass.length !== candidates.length) {
    skippedCriteria.push("strategic-class: at least one candidate does not declare a strategic class");
    snapshots.push(createSnapshot("strategic-class", candidates, "Strategic class was not applied."));
    return candidates;
  }

  const bestClass = STRATEGIC_CLASS_ORDER.find((strategicClass) =>
    candidatesWithClass.some((candidate) => candidate.strategicClass === strategicClass)
  );

  if (!bestClass) {
    skippedCriteria.push("strategic-class: no supported strategic class was present");
    snapshots.push(createSnapshot("strategic-class", candidates, "Strategic class was not applied."));
    return candidates;
  }

  const filtered = candidates.filter((candidate) => candidate.strategicClass === bestClass);
  appliedCriteria.push(`strategic-class: kept ${bestClass}`);
  snapshots.push(createSnapshot("strategic-class", filtered, `Kept ${bestClass} opportunities.`));
  return filtered;
}

function applyActiveObjectiveCriterion(
  activeObjective: StrategicObjective | undefined,
  candidates: StrategicOpportunity[],
  snapshots: StrategicComparisonCandidateSnapshot[],
  appliedCriteria: string[],
  skippedCriteria: string[]
): StrategicOpportunity[] {
  if (!activeObjective) {
    skippedCriteria.push("active-objective: no active objective was provided");
    snapshots.push(createSnapshot("active-objective", candidates, "No active objective was available."));
    return candidates;
  }

  const aligned = candidates.filter((candidate) =>
    candidate.objectives?.includes(activeObjective)
  );

  if (aligned.length === 0) {
    skippedCriteria.push(`active-objective: no candidate contributes to ${activeObjective}`);
    snapshots.push(createSnapshot("active-objective", candidates, "No candidate was aligned."));
    return candidates;
  }

  if (aligned.length === candidates.length) {
    skippedCriteria.push(`active-objective: all candidates contribute to ${activeObjective}`);
    snapshots.push(createSnapshot("active-objective", candidates, "All candidates were aligned."));
    return candidates;
  }

  appliedCriteria.push(`active-objective: kept candidates aligned with ${activeObjective}`);
  snapshots.push(createSnapshot("active-objective", aligned, `Kept candidates aligned with ${activeObjective}.`));
  return aligned;
}

function applyEtaCriterion(
  candidates: StrategicOpportunity[],
  snapshots: StrategicComparisonCandidateSnapshot[],
  appliedCriteria: string[],
  skippedCriteria: string[]
): StrategicOpportunity[] {
  const impacts = candidates.map((candidate) => candidate.etaImpact);

  if (impacts.some((impact) => !impact || !isFiniteNumber(impact.reductionSeconds))) {
    skippedCriteria.push("eta-reduction: at least one candidate lacks a measured ETA reduction");
    snapshots.push(createSnapshot("eta-reduction", candidates, "ETA reduction was not comparable."));
    return candidates;
  }

  const objective = impacts[0]?.objective;

  if (!objective || impacts.some((impact) => impact?.objective !== objective)) {
    skippedCriteria.push("eta-reduction: ETA impacts target different objectives or milestones");
    snapshots.push(createSnapshot("eta-reduction", candidates, "ETA targets were incompatible."));
    return candidates;
  }

  const reductions = candidates.map((candidate) => candidate.etaImpact?.reductionSeconds ?? 0);
  const bestReduction = Math.max(...reductions);
  const filtered = candidates.filter(
    (candidate) => candidate.etaImpact?.reductionSeconds === bestReduction
  );

  if (filtered.length === candidates.length) {
    skippedCriteria.push("eta-reduction: candidates have equal ETA reduction");
    snapshots.push(createSnapshot("eta-reduction", candidates, "ETA reductions were tied."));
    return candidates;
  }

  appliedCriteria.push(`eta-reduction: kept ${bestReduction}s reduction for ${objective}`);
  snapshots.push(createSnapshot("eta-reduction", filtered, `Kept best ETA reduction for ${objective}.`));
  return filtered;
}

function applyEfficiencyCriterion(
  candidates: StrategicOpportunity[],
  snapshots: StrategicComparisonCandidateSnapshot[],
  appliedCriteria: string[],
  skippedCriteria: string[]
): StrategicOpportunity[] {
  const commonMetric = findComparableEfficiencyMetric(candidates);

  if (!commonMetric) {
    skippedCriteria.push("efficiency-metric: no common compatible efficiency metric was present");
    snapshots.push(createSnapshot("efficiency-metric", candidates, "Efficiency metrics were not comparable."));
    return candidates;
  }

  const values = candidates.map((candidate) => findMatchingMetric(candidate, commonMetric)?.value ?? 0);
  const bestValue = Math.max(...values);
  const filtered = candidates.filter(
    (candidate) => findMatchingMetric(candidate, commonMetric)?.value === bestValue
  );

  if (filtered.length === candidates.length) {
    skippedCriteria.push("efficiency-metric: candidates have equal compatible efficiency");
    snapshots.push(createSnapshot("efficiency-metric", candidates, "Efficiency metrics were tied."));
    return candidates;
  }

  appliedCriteria.push(
    `efficiency-metric: kept best ${commonMetric.type} in ${commonMetric.unit} over ${commonMetric.horizonSeconds}s`
  );
  snapshots.push(createSnapshot("efficiency-metric", filtered, `Kept best compatible ${commonMetric.type}.`));
  return filtered;
}

function findComparableEfficiencyMetric(
  candidates: StrategicOpportunity[]
): StrategicEfficiencyMetric | null {
  const firstMetrics = candidates[0]?.efficiencyMetrics ?? [];
  const commonMetrics: StrategicEfficiencyMetric[] = [];

  for (const metric of firstMetrics) {
    if (!isSupportedHigherIsBetterMetric(metric)) {
      continue;
    }

    const matches = candidates.every((candidate) =>
      Boolean(findMatchingMetric(candidate, metric))
    );

    if (matches) {
      commonMetrics.push(metric);
    }
  }

  return commonMetrics.length === 1 ? commonMetrics[0] : null;
}

function findMatchingMetric(
  candidate: StrategicOpportunity,
  metric: StrategicEfficiencyMetric
): StrategicEfficiencyMetric | undefined {
  return candidate.efficiencyMetrics?.find(
    (candidateMetric) =>
      candidateMetric.type === metric.type &&
      candidateMetric.unit === metric.unit &&
      candidateMetric.horizonSeconds === metric.horizonSeconds &&
      isSupportedHigherIsBetterMetric(candidateMetric)
  );
}

function isSupportedHigherIsBetterMetric(metric: StrategicEfficiencyMetric): boolean {
  return [
    "ram-gain-per-money",
    "money-gain-per-money",
    "reputation-gain-per-money",
    "xp-gain-per-money",
    "time-saved-per-money",
  ].includes(metric.type);
}

function selectIfUnique(
  candidates: StrategicOpportunity[],
  inputOpportunityCount: number,
  snapshots: StrategicComparisonCandidateSnapshot[],
  appliedCriteria: string[],
  skippedCriteria: string[]
): StrategicComparisonResult | null {
  if (candidates.length !== 1) {
    return null;
  }

  const selectedOpportunity = candidates[0];

  return {
    status: "selected",
    inputOpportunityCount,
    eligibleOpportunityCount: candidates.length,
    selectedOpportunity,
    candidatesByCriterion: snapshots,
    appliedCriteria,
    skippedCriteria,
    ambiguityReason: null,
    diagnostic: `Selected ${selectedOpportunity.id} through lexicographic comparison.`,
  };
}

function createSnapshot(
  criterion: StrategicComparisonCriterion,
  candidates: StrategicOpportunity[],
  explanation: string
): StrategicComparisonCandidateSnapshot {
  return {
    criterion,
    opportunityIds: candidates.map((candidate) => candidate.id).sort(),
    explanation,
  };
}

function isFiniteNumber(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
