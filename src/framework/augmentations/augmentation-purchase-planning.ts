import type { AugmentationPricingConfiguration } from "./augmentation-pricing-model";

export type AugmentationPurchasePlanningStatus =
  | "planned"
  | "nothing-to-plan"
  | "blocked"
  | "unaffordable"
  | "partial"
  | "invalid"
  | "failed";

export interface AugmentationPurchaseTarget {
  readonly name: string;
  readonly desiredFinalCount: number;
  readonly includePrerequisites: boolean;
  readonly acceptableFactions?: readonly string[];
  readonly targetId?: string;
}

export interface AugmentationPurchasePlanningOptions {
  readonly purchaseTieBreak: "dependency-depth-then-name";
  readonly factionTieBreak: "name-ascending";
}

export interface AugmentationPurchasePlanningRequest {
  readonly snapshotObservedAt: number;
  readonly targets: readonly AugmentationPurchaseTarget[];
  readonly availableMoney: number;
  readonly financialReserve: number;
  readonly pricing: AugmentationPricingConfiguration;
  readonly options?: AugmentationPurchasePlanningOptions;
}

export type AugmentationPurchaseRelationship = "explicit-target" | "prerequisite";

export interface AugmentationPlanningIssue {
  readonly code: string;
  readonly message: string;
  readonly augmentationName?: string;
  readonly faction?: string;
  readonly targetIds: readonly string[];
}

export interface AugmentationPrerequisiteClosureEntry {
  readonly name: string;
  readonly relationship: AugmentationPurchaseRelationship;
  readonly requiredByTargetIds: readonly string[];
  readonly prerequisites: readonly string[] | null;
  readonly dependencyDepth: number | null;
  readonly desiredFinalCount: number;
  readonly ownedBeforePlanning: number;
  readonly copiesToPurchase: number;
}

export interface AugmentationProjectedPurchase {
  readonly sequenceIndex: number;
  readonly augmentationName: string;
  readonly selectedFaction: string;
  readonly baseObservedPrice: number;
  readonly projectedPrice: number;
  readonly priceMultiplier: number;
  readonly reputationRequired: number;
  readonly observedReputationRequired: number;
  readonly factionReputation: number;
  readonly ownershipBefore: number;
  readonly ownershipAfter: number;
  readonly relationship: AugmentationPurchaseRelationship;
  readonly targetIds: readonly string[];
  readonly explanation: string;
}

export interface AugmentationTargetSummary {
  readonly targetId: string;
  readonly name: string;
  readonly desiredFinalCount: number;
  readonly ownedBeforePlanning: number;
  readonly projectedFinalCount: number;
  readonly explanation: string;
}

export interface AugmentationBlockedTarget extends AugmentationTargetSummary {
  readonly issues: readonly AugmentationPlanningIssue[];
}

export interface AugmentationPurchasePlan {
  readonly planId: string;
  readonly snapshotObservedAt: number;
  readonly originalTargets: readonly AugmentationPurchaseTarget[];
  readonly prerequisiteClosure: readonly AugmentationPrerequisiteClosureEntry[];
  readonly availableMoney: number;
  readonly financialReserve: number;
  readonly spendableBudget: number;
  readonly totalProjectedCost: number;
  readonly projectedRemainingBudget: number;
  readonly purchases: readonly AugmentationProjectedPurchase[];
  readonly targetsAlreadySatisfied: readonly AugmentationTargetSummary[];
  readonly targetsSatisfiedByPlan: readonly AugmentationTargetSummary[];
  readonly blockedTargets: readonly AugmentationBlockedTarget[];
  readonly unknownFacts: readonly AugmentationPlanningIssue[];
  readonly warnings: readonly AugmentationPlanningIssue[];
  readonly complete: boolean;
  readonly explanation: string;
}

export interface AugmentationPurchasePlanningResult {
  readonly status: AugmentationPurchasePlanningStatus;
  readonly plan: AugmentationPurchasePlan | null;
  readonly warnings: readonly AugmentationPlanningIssue[];
  readonly errors: readonly AugmentationPlanningIssue[];
  readonly explanation: string;
}

export const DEFAULT_AUGMENTATION_PURCHASE_PLANNING_OPTIONS: Readonly<AugmentationPurchasePlanningOptions> =
  Object.freeze({
    purchaseTieBreak: "dependency-depth-then-name",
    factionTieBreak: "name-ascending",
  });
