import type {
  StrategicClass,
  StrategicEfficiencyMetric,
  StrategicEtaImpact,
  StrategicGoal,
  StrategicImpact,
  StrategicObjective,
} from "../strategy/strategic-decision";
import type { AugmentationPurchaseTarget } from "./augmentation-purchase-planning";

export interface AugmentationPortfolioEvidence {
  readonly id: string;
  readonly source: string;
  readonly explanation: string;
}

/**
 * One explicitly supplied, indivisible augmentation target portfolio.
 *
 * This model deliberately contains no discovery rule, numeric priority, score,
 * generic ROI, purchase command, installation advice, or reset advice.
 */
export interface AugmentationTargetPortfolio {
  readonly id: string;
  readonly title: string;
  readonly purpose: string;
  readonly targets: readonly AugmentationPurchaseTarget[];
  readonly supportedGoals: readonly StrategicGoal[];
  readonly alignedObjectives: readonly StrategicObjective[];
  readonly strategicClass: StrategicClass;
  readonly explanation: string;
  readonly requiredJustification?: string;
  readonly impact?: Readonly<StrategicImpact>;
  readonly etaImpact?: Readonly<StrategicEtaImpact>;
  readonly efficiencyMetrics?: readonly Readonly<StrategicEfficiencyMetric>[];
  readonly evidence?: readonly Readonly<AugmentationPortfolioEvidence>[];
}

/**
 * Creates an immutable canonical representation. Sorting only affects fields
 * whose order has no meaning; no target or requested multiplicity is changed.
 */
export function createAugmentationTargetPortfolio(
  portfolio: AugmentationTargetPortfolio
): AugmentationTargetPortfolio {
  const targets = portfolio.targets
    .map((target): AugmentationPurchaseTarget => Object.freeze({
      name: target.name.trim(),
      desiredFinalCount: target.desiredFinalCount,
      includePrerequisites: target.includePrerequisites,
      acceptableFactions: target.acceptableFactions
        ? Object.freeze(target.acceptableFactions
          .map((faction) => faction.trim())
          .sort((a, b) => a.localeCompare(b)))
        : undefined,
      targetId: target.targetId?.trim(),
    }))
    .sort(compareTargets);
  const impact = portfolio.impact
    ? Object.freeze({ ...portfolio.impact })
    : undefined;
  const etaImpact = portfolio.etaImpact
    ? Object.freeze({ ...portfolio.etaImpact })
    : undefined;
  const efficiencyMetrics = portfolio.efficiencyMetrics
    ? Object.freeze(portfolio.efficiencyMetrics
      .map((metric) => Object.freeze({ ...metric }))
      .sort(compareEfficiencyMetrics))
    : undefined;
  const evidence = portfolio.evidence
    ? Object.freeze(portfolio.evidence
      .map((entry) => Object.freeze({ ...entry }))
      .sort((a, b) => a.id.localeCompare(b.id)))
    : undefined;

  return Object.freeze({
    id: portfolio.id.trim(),
    title: portfolio.title.trim(),
    purpose: portfolio.purpose.trim(),
    targets: Object.freeze(targets),
    supportedGoals: Object.freeze(uniqueSorted(portfolio.supportedGoals)),
    alignedObjectives: Object.freeze(uniqueSorted(portfolio.alignedObjectives)),
    strategicClass: portfolio.strategicClass,
    explanation: portfolio.explanation.trim(),
    requiredJustification: portfolio.requiredJustification?.trim(),
    impact,
    etaImpact,
    efficiencyMetrics,
    evidence,
  });
}

function compareTargets(
  a: AugmentationPurchaseTarget,
  b: AugmentationPurchaseTarget
): number {
  return a.name.localeCompare(b.name)
    || (a.targetId ?? "").localeCompare(b.targetId ?? "")
    || a.desiredFinalCount - b.desiredFinalCount;
}

function compareEfficiencyMetrics(
  a: Readonly<StrategicEfficiencyMetric>,
  b: Readonly<StrategicEfficiencyMetric>
): number {
  return a.type.localeCompare(b.type)
    || a.unit.localeCompare(b.unit)
    || a.horizonSeconds - b.horizonSeconds;
}

function uniqueSorted<T extends string>(values: readonly T[]): T[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}
