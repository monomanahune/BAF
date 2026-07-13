import type {
  AugmentationObservation,
  AugmentationObservationIssue,
  AugmentationSnapshot,
} from "./augmentation-observation";
import {
  DEFAULT_AUGMENTATION_PURCHASE_PLANNING_OPTIONS,
  type AugmentationBlockedTarget,
  type AugmentationPlanningIssue,
  type AugmentationPrerequisiteClosureEntry,
  type AugmentationProjectedPurchase,
  type AugmentationPurchasePlan,
  type AugmentationPurchasePlanningRequest,
  type AugmentationPurchasePlanningResult,
  type AugmentationPurchaseRelationship,
  type AugmentationPurchaseTarget,
  type AugmentationTargetSummary,
} from "./augmentation-purchase-planning";
import {
  Bitburner301AugmentationPricingModel,
  createInitialAugmentationPricingState,
  type AugmentationPricingModel,
  type AugmentationPricingState,
} from "./augmentation-pricing-model";

interface NormalizedTarget extends AugmentationPurchaseTarget {
  readonly targetId: string;
  readonly acceptableFactions: readonly string[];
}

interface ClosureNode {
  readonly name: string;
  readonly requiredByTargetIds: Set<string>;
  relationship: AugmentationPurchaseRelationship;
  desiredFinalCount: number;
  prerequisites: readonly string[] | null;
  dependencyDepth: number | null;
}

interface PlannerState {
  readonly snapshot: AugmentationSnapshot;
  readonly request: AugmentationPurchasePlanningRequest;
  readonly pricingModel: AugmentationPricingModel;
  readonly observations: ReadonlyMap<string, AugmentationObservation>;
  readonly ownership: ReadonlyMap<string, number>;
  readonly targets: readonly NormalizedTarget[];
  readonly targetByName: ReadonlyMap<string, NormalizedTarget>;
  readonly closure: Map<string, ClosureNode>;
  readonly unknownIssues: AugmentationPlanningIssue[];
  readonly blockedIssues: AugmentationPlanningIssue[];
}

const UNKNOWN_CODES = new Set([
  "unknown-augmentation",
  "unknown-prerequisites",
  "unknown-price",
  "unknown-reputation-requirement",
  "unknown-faction-offers",
  "unknown-faction-reputation",
]);

export class AugmentationPurchasePlanner {
  constructor(
    private readonly pricingModel: AugmentationPricingModel = new Bitburner301AugmentationPricingModel()
  ) {}

  public plan(
    snapshot: AugmentationSnapshot,
    request: AugmentationPurchasePlanningRequest
  ): AugmentationPurchasePlanningResult {
    try {
      return this.planSafely(snapshot, request);
    } catch (error) {
      const failure = planningIssue(
        "unexpected-planner-error",
        error instanceof Error ? error.message : String(error)
      );

      return freezeResult({
        status: "failed",
        plan: null,
        warnings: [],
        errors: [failure],
        explanation: `Augmentation purchase planning failed unexpectedly: ${failure.message}`,
      });
    }
  }

  private planSafely(
    snapshot: AugmentationSnapshot,
    request: AugmentationPurchasePlanningRequest
  ): AugmentationPurchasePlanningResult {
    const validationErrors = validateInputs(snapshot, request);

    if (validationErrors.length > 0) {
      return freezeResult({
        status: "invalid",
        plan: null,
        warnings: [],
        errors: validationErrors,
        explanation: `Invalid augmentation purchase planning input: ${validationErrors[0].message}`,
      });
    }

    const targets = normalizeTargets(request.targets);
    const observations = new Map(snapshot.augmentations.map((augmentation) => [augmentation.name, augmentation]));
    const ownership = buildOwnership(snapshot);
    const targetByName = new Map(targets.map((target) => [target.name, target]));
    const state: PlannerState = {
      snapshot,
      request,
      pricingModel: this.pricingModel,
      observations,
      ownership,
      targets,
      targetByName,
      closure: new Map(),
      unknownIssues: [],
      blockedIssues: [],
    };
    const cycle = expandPrerequisiteClosure(state);

    if (cycle) {
      return freezeResult({
        status: "invalid",
        plan: null,
        warnings: [],
        errors: [planningIssue(
          "prerequisite-cycle",
          `Prerequisite cycle detected: ${cycle.join(" -> ")}.`,
          cycle[0],
          undefined,
          targets.map((target) => target.targetId)
        )],
        explanation: `Invalid augmentation prerequisite graph: ${cycle.join(" -> ")}.`,
      });
    }

    applyPrerequisiteInclusionConstraints(state);
    const targetsAlreadySatisfied = targets
      .filter((target) => (ownership.get(target.name) ?? 0) >= target.desiredFinalCount)
      .map((target) => targetSummary(target, ownership.get(target.name) ?? 0, ownership.get(target.name) ?? 0, "Already satisfied by installed or purchased ownership."));
    const spendableBudget = Math.max(0, request.availableMoney - request.financialReserve);
    const warnings = buildPlanningWarnings(snapshot, request);

    if (targetsAlreadySatisfied.length === targets.length) {
      const plan = createPlan({
        snapshot,
        request,
        targets,
        closure: closureEntries(state),
        spendableBudget,
        purchases: [],
        targetsAlreadySatisfied,
        targetsSatisfiedByPlan: [],
        blockedTargets: [],
        unknownFacts: [],
        warnings,
        complete: true,
        explanation: "All requested augmentation targets are already satisfied.",
      });

      return freezeResult({
        status: "nothing-to-plan",
        plan,
        warnings,
        errors: [],
        explanation: plan.explanation,
      });
    }

    const projection = projectPurchases(state);
    const allIssues = sortIssues([...state.unknownIssues, ...state.blockedIssues, ...projection.issues]);
    const unknownFacts = allIssues.filter((issue) => UNKNOWN_CODES.has(issue.code));
    const targetIssues = groupIssuesByTarget(allIssues);
    const projectedOwnership = projection.projectedOwnership;
    const targetsSatisfiedByPlan = targets
      .filter((target) =>
        (ownership.get(target.name) ?? 0) < target.desiredFinalCount &&
        (projectedOwnership.get(target.name) ?? 0) >= target.desiredFinalCount &&
        !(targetIssues.get(target.targetId)?.length)
      )
      .map((target) => targetSummary(
        target,
        ownership.get(target.name) ?? 0,
        projectedOwnership.get(target.name) ?? 0,
        "The projected purchase sequence reaches the requested final ownership."
      ));
    const blockedTargets = targets
      .filter((target) => (ownership.get(target.name) ?? 0) < target.desiredFinalCount)
      .filter((target) => (targetIssues.get(target.targetId)?.length ?? 0) > 0)
      .map((target): AugmentationBlockedTarget => Object.freeze({
        ...targetSummary(
          target,
          ownership.get(target.name) ?? 0,
          projectedOwnership.get(target.name) ?? ownership.get(target.name) ?? 0,
          "The complete target cannot currently be guaranteed."
        ),
        issues: Object.freeze(sortIssues(targetIssues.get(target.targetId) ?? [])),
      }));
    const completeSequence = blockedTargets.length === 0 && targetsSatisfiedByPlan.length + targetsAlreadySatisfied.length === targets.length;
    const totalProjectedCost = projection.purchases.reduce((total, purchase) => total + purchase.projectedPrice, 0);
    const status: AugmentationPurchasePlanningResult["status"] = unknownFacts.length > 0
      ? "partial"
      : blockedTargets.length > 0
        ? "blocked"
        : totalProjectedCost > spendableBudget
          ? "unaffordable"
          : "planned";
    const explanation = buildExplanation(status, projection.purchases.length, totalProjectedCost, spendableBudget);
    const plan = createPlan({
      snapshot,
      request,
      targets,
      closure: closureEntries(state),
      spendableBudget,
      purchases: projection.purchases,
      targetsAlreadySatisfied,
      targetsSatisfiedByPlan,
      blockedTargets,
      unknownFacts,
      warnings,
      complete: completeSequence,
      explanation,
    });

    return freezeResult({
      status,
      plan,
      warnings,
      errors: allIssues,
      explanation,
    });
  }
}

function validateInputs(
  snapshot: AugmentationSnapshot,
  request: AugmentationPurchasePlanningRequest
): AugmentationPlanningIssue[] {
  const errors: AugmentationPlanningIssue[] = [];

  if (!Number.isFinite(snapshot.observedAt) || snapshot.observedAt < 0) {
    errors.push(planningIssue("invalid-snapshot-reference", "Snapshot observedAt must be a non-negative finite number."));
  }

  if (request.snapshotObservedAt !== snapshot.observedAt) {
    errors.push(planningIssue("snapshot-reference-mismatch", "The request snapshot reference does not match the supplied snapshot."));
  }

  if (!Number.isFinite(request.availableMoney) || request.availableMoney < 0) {
    errors.push(planningIssue("invalid-available-money", "Available money must be a non-negative finite number."));
  }

  if (!Number.isFinite(request.financialReserve) || request.financialReserve < 0) {
    errors.push(planningIssue("invalid-financial-reserve", "Financial reserve must be a non-negative finite number."));
  }

  validatePricing(request, errors);

  if (request.targets.length === 0) {
    errors.push(planningIssue("empty-targets", "At least one explicit augmentation target is required."));
  }

  const augmentationNames = new Set<string>();
  const observations = new Map<string, AugmentationObservation>();

  for (const augmentation of snapshot.augmentations) {
    if (!augmentation.name.trim() || augmentationNames.has(augmentation.name)) {
      errors.push(planningIssue("invalid-augmentation-identity", `Snapshot augmentation identity is empty or duplicated: ${augmentation.name || "<empty>"}.`, augmentation.name));
      continue;
    }

    augmentationNames.add(augmentation.name);
    observations.set(augmentation.name, augmentation);
    validateCount(augmentation.installedCount, "installed", augmentation.name, errors);
    validateCount(augmentation.purchasedCount, "purchased", augmentation.name, errors);

    if (augmentation.price !== null && (!Number.isFinite(augmentation.price) || augmentation.price < 0)) {
      errors.push(planningIssue("invalid-price", `Observed price for ${augmentation.name} must be non-negative and finite.`, augmentation.name));
    }

    if (augmentation.reputationRequired !== null && (!Number.isFinite(augmentation.reputationRequired) || augmentation.reputationRequired < 0)) {
      errors.push(planningIssue("invalid-reputation-requirement", `Observed reputation requirement for ${augmentation.name} must be non-negative and finite.`, augmentation.name));
    }
  }

  validateOwnership(snapshot, observations, errors);
  validateFactions(snapshot, errors);

  const targetNames = new Set<string>();
  const targetIds = new Set<string>();

  for (const target of request.targets) {
    const name = target.name.trim();
    const targetId = (target.targetId ?? `target:${name}`).trim();

    if (!name) {
      errors.push(planningIssue("empty-target-name", "Target augmentation name must not be empty."));
      continue;
    }

    if (targetNames.has(name)) {
      errors.push(planningIssue("duplicate-target", `Target ${name} is requested more than once.`, name));
    }
    targetNames.add(name);

    if (!targetId || targetIds.has(targetId)) {
      errors.push(planningIssue("invalid-target-id", `Target diagnostic identifier is empty or duplicated: ${targetId || "<empty>"}.`, name));
    }
    targetIds.add(targetId);

    if (!Number.isInteger(target.desiredFinalCount) || target.desiredFinalCount <= 0) {
      errors.push(planningIssue("invalid-target-multiplicity", `Target ${name} must request a positive integer final count.`, name, undefined, [targetId]));
    }

    const observation = observations.get(name);

    if (!observation) {
      errors.push(planningIssue("unknown-target", `Target ${name} does not exist in the snapshot.`, name, undefined, [targetId]));
    } else if (observation.repeatable !== true && target.desiredFinalCount > 1) {
      errors.push(planningIssue("non-repeatable-multiplicity", `Non-repeatable target ${name} cannot request final count ${target.desiredFinalCount}.`, name, undefined, [targetId]));
    }

    const factions = target.acceptableFactions ?? [];
    if (factions.some((faction) => !faction.trim()) || new Set(factions).size !== factions.length) {
      errors.push(planningIssue("invalid-faction-constraint", `Target ${name} has empty or duplicate acceptable factions.`, name, undefined, [targetId]));
    }
  }

  const options = request.options ?? DEFAULT_AUGMENTATION_PURCHASE_PLANNING_OPTIONS;
  if (options.purchaseTieBreak !== "dependency-depth-then-name" || options.factionTieBreak !== "name-ascending") {
    errors.push(planningIssue("unsupported-planning-option", "The request contains an unsupported deterministic planning option."));
  }

  return sortIssues(errors);
}

function validatePricing(request: AugmentationPurchasePlanningRequest, errors: AugmentationPlanningIssue[]): void {
  const entries: readonly [string, number][] = [
    ["standardPurchaseMultiplier", request.pricing.standardPurchaseMultiplier],
    ["neuroFluxLevelMultiplier", request.pricing.neuroFluxLevelMultiplier],
    ["shadowsOfAnarchyPurchaseMultiplier", request.pricing.shadowsOfAnarchyPurchaseMultiplier],
    ["shadowsOfAnarchyReputationMultiplier", request.pricing.shadowsOfAnarchyReputationMultiplier],
  ];

  for (const [name, value] of entries) {
    if (!Number.isFinite(value) || value <= 0) {
      errors.push(planningIssue("invalid-pricing-configuration", `${name} must be a positive finite number.`));
    }
  }
}

function validateCount(count: number, kind: string, name: string, errors: AugmentationPlanningIssue[]): void {
  if (!Number.isInteger(count) || count < 0) {
    errors.push(planningIssue("invalid-ownership", `${kind} ownership for ${name} must be a non-negative integer.`, name));
  }
}

function validateOwnership(
  snapshot: AugmentationSnapshot,
  observations: ReadonlyMap<string, AugmentationObservation>,
  errors: AugmentationPlanningIssue[]
): void {
  const validateEntries = (
    entries: readonly { readonly name: string; readonly count: number }[],
    field: "installedCount" | "purchasedCount"
  ): void => {
    const seen = new Set<string>();

    for (const entry of entries) {
      validateCount(entry.count, field, entry.name, errors);
      if (!entry.name.trim() || seen.has(entry.name)) {
        errors.push(planningIssue("invalid-ownership", `Ownership entry is empty or duplicated: ${entry.name || "<empty>"}.`, entry.name));
      }
      seen.add(entry.name);

      const observation = observations.get(entry.name);
      if (!observation || observation[field] !== entry.count) {
        errors.push(planningIssue("inconsistent-ownership", `Ownership entry for ${entry.name} is inconsistent with its augmentation observation.`, entry.name));
      }
    }

    for (const observation of observations.values()) {
      const expected = observation[field];
      const actual = entries.find((entry) => entry.name === observation.name)?.count ?? 0;
      if (actual !== expected) {
        errors.push(planningIssue("inconsistent-ownership", `Ownership count for ${observation.name} is inconsistent across the snapshot.`, observation.name));
      }
    }
  };

  validateEntries(snapshot.installedAugmentations, "installedCount");
  validateEntries(snapshot.purchasedAugmentations, "purchasedCount");
}

function validateFactions(snapshot: AugmentationSnapshot, errors: AugmentationPlanningIssue[]): void {
  if (new Set(snapshot.joinedFactions).size !== snapshot.joinedFactions.length || snapshot.joinedFactions.some((faction) => !faction.trim())) {
    errors.push(planningIssue("invalid-joined-factions", "Joined factions must be non-empty and unique."));
  }

  const seen = new Set<string>();
  for (const entry of snapshot.factionReputations) {
    if (!entry.faction.trim() || seen.has(entry.faction)) {
      errors.push(planningIssue("invalid-faction-reputation", `Faction reputation identity is empty or duplicated: ${entry.faction || "<empty>"}.`, undefined, entry.faction));
    }
    seen.add(entry.faction);

    if (entry.reputation !== null && (!Number.isFinite(entry.reputation) || entry.reputation < 0)) {
      errors.push(planningIssue("invalid-faction-reputation", `Faction reputation for ${entry.faction} must be non-negative and finite.`, undefined, entry.faction));
    }
  }
}

function normalizeTargets(targets: readonly AugmentationPurchaseTarget[]): readonly NormalizedTarget[] {
  return Object.freeze(targets.map((target): NormalizedTarget => Object.freeze({
    name: target.name.trim(),
    desiredFinalCount: target.desiredFinalCount,
    includePrerequisites: target.includePrerequisites,
    acceptableFactions: Object.freeze([...(target.acceptableFactions ?? [])].sort((a, b) => a.localeCompare(b))),
    targetId: (target.targetId ?? `target:${target.name.trim()}`).trim(),
  })).sort((a, b) => a.name.localeCompare(b.name) || a.targetId.localeCompare(b.targetId)));
}

function buildOwnership(snapshot: AugmentationSnapshot): ReadonlyMap<string, number> {
  return new Map(snapshot.augmentations.map((augmentation) => [
    augmentation.name,
    augmentation.installedCount + augmentation.purchasedCount,
  ]));
}

function expandPrerequisiteClosure(state: PlannerState): readonly string[] | null {
  const visited = new Set<string>();
  const visiting: string[] = [];

  const visit = (
    name: string,
    target: NormalizedTarget,
    relationship: AugmentationPurchaseRelationship,
    desiredFinalCount: number
  ): readonly string[] | null => {
    let node = state.closure.get(name);
    const observation = state.observations.get(name);

    if (!node) {
      node = {
        name,
        requiredByTargetIds: new Set(),
        relationship,
        desiredFinalCount,
        prerequisites: observation?.prerequisites ? Object.freeze([...observation.prerequisites].sort((a, b) => a.localeCompare(b))) : null,
        dependencyDepth: null,
      };
      state.closure.set(name, node);
    } else {
      node.desiredFinalCount = Math.max(node.desiredFinalCount, desiredFinalCount);
      if (relationship === "explicit-target") {
        node.relationship = "explicit-target";
      }
    }
    node.requiredByTargetIds.add(target.targetId);

    const cycleStart = visiting.indexOf(name);
    if (cycleStart >= 0) {
      return Object.freeze([...visiting.slice(cycleStart), name]);
    }

    if (visited.has(`${target.targetId}|${name}`)) {
      return null;
    }

    if (!observation) {
      state.unknownIssues.push(planningIssue("unknown-augmentation", `Prerequisite ${name} is absent from the snapshot.`, name, undefined, [target.targetId]));
      visited.add(`${target.targetId}|${name}`);
      return null;
    }

    if (observation.prerequisites === null) {
      if ((state.ownership.get(name) ?? 0) < desiredFinalCount) {
        state.unknownIssues.push(planningIssue("unknown-prerequisites", `Prerequisites for ${name} are unknown.`, name, undefined, [target.targetId]));
      }
      visited.add(`${target.targetId}|${name}`);
      return null;
    }

    visiting.push(name);
    for (const prerequisite of [...observation.prerequisites].sort((a, b) => a.localeCompare(b))) {
      const cycle = visit(prerequisite, target, "prerequisite", 1);
      if (cycle) return cycle;
    }
    visiting.pop();
    visited.add(`${target.targetId}|${name}`);
    return null;
  };

  for (const target of state.targets) {
    const cycle = visit(target.name, target, "explicit-target", target.desiredFinalCount);
    if (cycle) return cycle;
  }

  for (const node of state.closure.values()) {
    node.dependencyDepth = calculateDependencyDepth(node.name, state.closure, new Map());
  }

  return null;
}

function calculateDependencyDepth(
  name: string,
  closure: ReadonlyMap<string, ClosureNode>,
  memo: Map<string, number>
): number {
  const existing = memo.get(name);
  if (existing !== undefined) return existing;
  const node = closure.get(name);
  const depth = !node?.prerequisites || node.prerequisites.length === 0
    ? 0
    : 1 + Math.max(...node.prerequisites.map((prerequisite) =>
      closure.has(prerequisite) ? calculateDependencyDepth(prerequisite, closure, memo) : 0
    ));
  memo.set(name, depth);
  return depth;
}

function applyPrerequisiteInclusionConstraints(state: PlannerState): void {
  for (const target of state.targets) {
    if (target.includePrerequisites) continue;
    const root = state.closure.get(target.name);
    for (const prerequisite of root?.prerequisites ?? []) {
      if ((state.ownership.get(prerequisite) ?? 0) < 1) {
        state.blockedIssues.push(planningIssue(
          "prerequisite-inclusion-disabled",
          `${target.name} requires ${prerequisite}, but automatic prerequisite inclusion is disabled.`,
          prerequisite,
          undefined,
          [target.targetId]
        ));
      }
    }
  }
}

function projectPurchases(state: PlannerState): {
  readonly purchases: readonly AugmentationProjectedPurchase[];
  readonly projectedOwnership: ReadonlyMap<string, number>;
  readonly issues: readonly AugmentationPlanningIssue[];
} {
  const purchases: AugmentationProjectedPurchase[] = [];
  const issues: AugmentationPlanningIssue[] = [];
  const projectedOwnership = new Map(state.ownership);
  const joinedFactions = new Set(state.snapshot.joinedFactions);
  const factionReputation = new Map(state.snapshot.factionReputations.map((entry) => [entry.faction, entry.reputation]));
  const orderedNodes = [...state.closure.values()].sort((a, b) =>
    (a.dependencyDepth ?? Number.MAX_SAFE_INTEGER) - (b.dependencyDepth ?? Number.MAX_SAFE_INTEGER) ||
    a.name.localeCompare(b.name)
  );
  let pricingState: AugmentationPricingState = createInitialAugmentationPricingState();

  for (const node of orderedNodes) {
    const observation = state.observations.get(node.name);
    const currentOwned = projectedOwnership.get(node.name) ?? 0;
    const copies = Math.max(0, node.desiredFinalCount - currentOwned);
    if (copies === 0) continue;

    const targetIds = Object.freeze([...node.requiredByTargetIds].sort((a, b) => a.localeCompare(b)));
    const existingNodeIssues = [...state.unknownIssues, ...state.blockedIssues]
      .filter((issue) => issue.augmentationName === node.name && issue.targetIds.some((targetId) => targetIds.includes(targetId)));
    if (existingNodeIssues.length > 0 || !observation) continue;

    const unavailablePrerequisite = (observation.prerequisites ?? []).find(
      (prerequisite) => (projectedOwnership.get(prerequisite) ?? 0) < 1
    );
    if (unavailablePrerequisite) {
      issues.push(planningIssue(
        "prerequisite-unavailable",
        `${node.name} cannot be projected because prerequisite ${unavailablePrerequisite} is not available.`,
        node.name,
        undefined,
        targetIds
      ));
      continue;
    }

    if (observation.price === null) {
      issues.push(planningIssue("unknown-price", `Observed price for ${node.name} is unknown.`, node.name, undefined, targetIds));
      continue;
    }

    if (observation.reputationRequired === null) {
      issues.push(planningIssue("unknown-reputation-requirement", `Observed reputation requirement for ${node.name} is unknown.`, node.name, undefined, targetIds));
      continue;
    }

    const targetConstraint = state.targetByName.get(node.name)?.acceptableFactions ?? [];
    const offeredJoinedFactions = [...new Set(observation.offeredByFactions)]
      .filter((faction) => joinedFactions.has(faction))
      .filter((faction) => targetConstraint.length === 0 || targetConstraint.includes(faction))
      .sort((a, b) => a.localeCompare(b));

    if (offeredJoinedFactions.length === 0) {
      const incompleteOffers = hasIncompleteCapability(state.snapshot, "faction-offers") || hasIncompleteCapability(state.snapshot, "joined-factions");
      issues.push(planningIssue(
        incompleteOffers ? "unknown-faction-offers" : "no-eligible-offering-faction",
        targetConstraint.length > 0
          ? `No joined observed offering faction for ${node.name} satisfies the target faction constraint.`
          : `No joined observed faction currently offers ${node.name}.`,
        node.name,
        undefined,
        targetIds
      ));
      continue;
    }

    for (let copy = 0; copy < copies; copy++) {
      const projection = statePricingProjection(state, node.name, observation.price, observation.reputationRequired, pricingState);
      const eligibleFactions = offeredJoinedFactions.filter((faction) => {
        const reputation = factionReputation.get(faction);
        return reputation !== null && reputation !== undefined && reputation >= projection.projectedReputationRequirement;
      });

      if (eligibleFactions.length === 0) {
        const unknownFaction = offeredJoinedFactions.find((faction) => {
          const reputation = factionReputation.get(faction);
          return reputation === null || reputation === undefined;
        });
        issues.push(planningIssue(
          unknownFaction ? "unknown-faction-reputation" : "insufficient-faction-reputation",
          unknownFaction
            ? `Faction reputation for ${unknownFaction} is unknown; eligibility for ${node.name} cannot be guaranteed.`
            : `No eligible offering faction has ${projection.projectedReputationRequirement} reputation required for ${node.name}.`,
          node.name,
          unknownFaction,
          targetIds
        ));
        break;
      }

      const selectedFaction = eligibleFactions[0];
      const factionRep = factionReputation.get(selectedFaction);
      if (factionRep === null || factionRep === undefined) {
        throw new Error(`Selected faction ${selectedFaction} has no observed reputation.`);
      }
      const ownershipBefore = projectedOwnership.get(node.name) ?? 0;
      const ownershipAfter = ownershipBefore + 1;
      purchases.push(Object.freeze({
        sequenceIndex: purchases.length + 1,
        augmentationName: node.name,
        selectedFaction,
        baseObservedPrice: observation.price,
        projectedPrice: projection.projectedPrice,
        priceMultiplier: projection.priceMultiplier,
        reputationRequired: projection.projectedReputationRequirement,
        observedReputationRequired: observation.reputationRequired,
        factionReputation: factionRep,
        ownershipBefore,
        ownershipAfter,
        relationship: node.relationship,
        targetIds,
        explanation: `${node.name} is supplied by joined faction ${selectedFaction}; ${projection.explanation}`,
      }));
      projectedOwnership.set(node.name, ownershipAfter);
      pricingState = statePricingAdvance(state, pricingState, node.name);
    }
  }

  return Object.freeze({
    purchases: Object.freeze(purchases),
    projectedOwnership,
    issues: Object.freeze(sortIssues(issues)),
  });
}

function statePricingProjection(
  state: PlannerState,
  augmentationName: string,
  observedPrice: number,
  observedReputationRequirement: number,
  pricingState: AugmentationPricingState
) {
  return state.pricingModel.project({
    augmentationName,
    observedPrice,
    observedReputationRequirement,
    state: pricingState,
    configuration: state.request.pricing,
  });
}

function statePricingAdvance(
  state: PlannerState,
  pricingState: AugmentationPricingState,
  augmentationName: string
): AugmentationPricingState {
  return state.pricingModel.advance(pricingState, augmentationName);
}

function closureEntries(state: PlannerState): readonly AugmentationPrerequisiteClosureEntry[] {
  return Object.freeze([...state.closure.values()]
    .map((node): AugmentationPrerequisiteClosureEntry => {
      const owned = state.ownership.get(node.name) ?? 0;
      return Object.freeze({
        name: node.name,
        relationship: node.relationship,
        requiredByTargetIds: Object.freeze([...node.requiredByTargetIds].sort((a, b) => a.localeCompare(b))),
        prerequisites: node.prerequisites ? Object.freeze([...node.prerequisites]) : null,
        dependencyDepth: node.dependencyDepth,
        desiredFinalCount: node.desiredFinalCount,
        ownedBeforePlanning: owned,
        copiesToPurchase: Math.max(0, node.desiredFinalCount - owned),
      });
    })
    .sort((a, b) =>
      (a.dependencyDepth ?? Number.MAX_SAFE_INTEGER) - (b.dependencyDepth ?? Number.MAX_SAFE_INTEGER) ||
      a.name.localeCompare(b.name)
    ));
}

function createPlan(input: {
  readonly snapshot: AugmentationSnapshot;
  readonly request: AugmentationPurchasePlanningRequest;
  readonly targets: readonly NormalizedTarget[];
  readonly closure: readonly AugmentationPrerequisiteClosureEntry[];
  readonly spendableBudget: number;
  readonly purchases: readonly AugmentationProjectedPurchase[];
  readonly targetsAlreadySatisfied: readonly AugmentationTargetSummary[];
  readonly targetsSatisfiedByPlan: readonly AugmentationTargetSummary[];
  readonly blockedTargets: readonly AugmentationBlockedTarget[];
  readonly unknownFacts: readonly AugmentationPlanningIssue[];
  readonly warnings: readonly AugmentationPlanningIssue[];
  readonly complete: boolean;
  readonly explanation: string;
}): AugmentationPurchasePlan {
  const totalProjectedCost = input.purchases.reduce((total, purchase) => total + purchase.projectedPrice, 0);
  const originalTargets = Object.freeze(input.targets.map((target): AugmentationPurchaseTarget => Object.freeze({
    name: target.name,
    desiredFinalCount: target.desiredFinalCount,
    includePrerequisites: target.includePrerequisites,
    acceptableFactions: Object.freeze([...target.acceptableFactions]),
    targetId: target.targetId,
  })));
  const fingerprintSource = [
    input.snapshot.observedAt,
    input.request.availableMoney,
    input.request.financialReserve,
    input.request.pricing.standardPurchaseMultiplier,
    input.request.pricing.neuroFluxLevelMultiplier,
    input.request.pricing.shadowsOfAnarchyPurchaseMultiplier,
    input.request.pricing.shadowsOfAnarchyReputationMultiplier,
    ...originalTargets.map((target) => `${target.targetId}:${target.name}:${target.desiredFinalCount}:${target.includePrerequisites}:${target.acceptableFactions?.join(",") ?? ""}`),
    ...input.closure.map((entry) => `${entry.name}:${entry.relationship}:${entry.requiredByTargetIds.join(",")}:${entry.prerequisites?.join(",") ?? "unknown"}:${entry.desiredFinalCount}:${entry.ownedBeforePlanning}`),
    ...input.purchases.map((purchase) => [
      purchase.sequenceIndex,
      purchase.augmentationName,
      purchase.selectedFaction,
      purchase.baseObservedPrice,
      purchase.projectedPrice,
      purchase.reputationRequired,
      purchase.factionReputation,
      purchase.ownershipBefore,
      purchase.ownershipAfter,
      purchase.relationship,
      purchase.targetIds.join(","),
    ].join(":")),
    ...input.blockedTargets.map((target) => `${target.targetId}:${target.projectedFinalCount}:${target.issues.map(issueSignature).join(",")}`),
    ...input.unknownFacts.map(issueSignature),
  ].join("|");

  return Object.freeze({
    planId: `app:${hashString(fingerprintSource)}`,
    snapshotObservedAt: input.snapshot.observedAt,
    originalTargets,
    prerequisiteClosure: Object.freeze([...input.closure]),
    availableMoney: input.request.availableMoney,
    financialReserve: input.request.financialReserve,
    spendableBudget: input.spendableBudget,
    totalProjectedCost,
    projectedRemainingBudget: input.spendableBudget - totalProjectedCost,
    purchases: Object.freeze([...input.purchases]),
    targetsAlreadySatisfied: Object.freeze([...input.targetsAlreadySatisfied]),
    targetsSatisfiedByPlan: Object.freeze([...input.targetsSatisfiedByPlan]),
    blockedTargets: Object.freeze([...input.blockedTargets]),
    unknownFacts: Object.freeze(sortIssues(input.unknownFacts)),
    warnings: Object.freeze(sortIssues(input.warnings)),
    complete: input.complete,
    explanation: input.explanation,
  });
}

function targetSummary(
  target: NormalizedTarget,
  ownedBeforePlanning: number,
  projectedFinalCount: number,
  explanation: string
): AugmentationTargetSummary {
  return Object.freeze({
    targetId: target.targetId,
    name: target.name,
    desiredFinalCount: target.desiredFinalCount,
    ownedBeforePlanning,
    projectedFinalCount,
    explanation,
  });
}

function groupIssuesByTarget(issues: readonly AugmentationPlanningIssue[]): ReadonlyMap<string, AugmentationPlanningIssue[]> {
  const result = new Map<string, AugmentationPlanningIssue[]>();
  for (const issue of issues) {
    for (const targetId of issue.targetIds) {
      const values = result.get(targetId) ?? [];
      values.push(issue);
      result.set(targetId, values);
    }
  }
  return result;
}

function hasIncompleteCapability(snapshot: AugmentationSnapshot, capability: string): boolean {
  return snapshot.capabilities.some((entry) => entry.capability === capability && entry.status !== "available") ||
    snapshot.warnings.some((warning) => warning.capability === capability);
}

function buildPlanningWarnings(
  snapshot: AugmentationSnapshot,
  request: AugmentationPurchasePlanningRequest
): readonly AugmentationPlanningIssue[] {
  const warnings = snapshot.warnings.map(observationIssueToPlanningIssue);
  warnings.push(planningIssue(
    "pricing-assumption",
    `Observed prices are treated as current Bitburner 3.0.1 prices (already including queued purchases); projected standard purchases use multiplier ${request.pricing.standardPurchaseMultiplier}.`
  ));
  return Object.freeze(sortIssues(warnings));
}

function observationIssueToPlanningIssue(issue: AugmentationObservationIssue): AugmentationPlanningIssue {
  return planningIssue(
    `snapshot-${issue.kind}`,
    issue.message,
    issue.capability?.startsWith("augmentation-") ? issue.subject : undefined,
    issue.capability === "faction-reputation" || issue.capability === "faction-offers" ? issue.subject : undefined
  );
}

function planningIssue(
  code: string,
  message: string,
  augmentationName?: string,
  faction?: string,
  targetIds: readonly string[] = []
): AugmentationPlanningIssue {
  return Object.freeze({
    code,
    message,
    augmentationName,
    faction,
    targetIds: Object.freeze([...targetIds].sort((a, b) => a.localeCompare(b))),
  });
}

function sortIssues(issues: readonly AugmentationPlanningIssue[]): AugmentationPlanningIssue[] {
  const unique = new Map<string, AugmentationPlanningIssue>();
  for (const issue of issues) unique.set(issueSignature(issue), issue);
  return [...unique.values()].sort((a, b) => issueSignature(a).localeCompare(issueSignature(b)));
}

function issueSignature(issue: AugmentationPlanningIssue): string {
  return [issue.code, issue.augmentationName ?? "", issue.faction ?? "", issue.targetIds.join(","), issue.message].join("|");
}

function buildExplanation(
  status: AugmentationPurchasePlanningResult["status"],
  purchaseCount: number,
  cost: number,
  spendableBudget: number
): string {
  switch (status) {
    case "planned":
      return `A complete ${purchaseCount}-purchase sequence costs ${cost} within spendable budget ${spendableBudget}.`;
    case "unaffordable":
      return `The complete sequence costs ${cost}, exceeding spendable budget ${spendableBudget}.`;
    case "partial":
      return "Only a diagnostic partial sequence can be described because required observations are unknown.";
    case "blocked":
      return "The prerequisite closure is known, but current faction or prerequisite eligibility blocks the complete sequence.";
    default:
      return "No complete augmentation purchase sequence was produced.";
  }
}

function freezeResult(result: AugmentationPurchasePlanningResult): AugmentationPurchasePlanningResult {
  return Object.freeze({
    status: result.status,
    plan: result.plan,
    warnings: Object.freeze(sortIssues(result.warnings)),
    errors: Object.freeze(sortIssues(result.errors)),
    explanation: result.explanation,
  });
}

function hashString(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
