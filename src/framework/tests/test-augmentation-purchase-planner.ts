import type { NS } from "@ns";
import type {
  AugmentationCapability,
  AugmentationCapabilityObservation,
  AugmentationFactionReputationObservation,
  AugmentationObservation,
  AugmentationObservationIssue,
  AugmentationSnapshot,
} from "../augmentations/augmentation-observation";
import { AugmentationPurchasePlanner } from "../augmentations/augmentation-purchase-planner";
import type {
  AugmentationPurchasePlanningRequest,
  AugmentationPurchasePlanningResult,
  AugmentationPurchaseTarget,
} from "../augmentations/augmentation-purchase-planning";
import {
  BITBURNER_3_0_1_PRICING_DEFAULTS,
  type AugmentationPricingModel,
} from "../augmentations/augmentation-pricing-model";

interface TestCase {
  readonly name: string;
  readonly run: () => string;
}

interface AugmentationInput {
  readonly name: string;
  readonly factions?: readonly string[];
  readonly price?: number | null;
  readonly reputationRequired?: number | null;
  readonly prerequisites?: readonly string[] | null;
  readonly installedCount?: number;
  readonly purchasedCount?: number;
  readonly repeatable?: boolean;
}

interface SnapshotOptions {
  readonly augmentations: readonly AugmentationInput[];
  readonly joinedFactions?: readonly string[];
  readonly factionReputations?: Readonly<Record<string, number | null>>;
  readonly warnings?: readonly AugmentationObservationIssue[];
  readonly reverseCollections?: boolean;
}

const OBSERVED_AT = 987654321;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "installed target already satisfied", run: testInstalledSatisfied },
    { name: "purchased target already satisfied", run: testPurchasedSatisfied },
    { name: "direct target planned", run: testDirectTarget },
    { name: "multi-level prerequisite order", run: testMultiLevelPrerequisites },
    { name: "shared prerequisite purchased once", run: testSharedPrerequisite },
    { name: "prerequisite cycle invalid", run: testPrerequisiteCycle },
    { name: "unknown prerequisites partial", run: testUnknownPrerequisites },
    { name: "automatic prerequisites disabled", run: testPrerequisitesDisabled },
    { name: "unjoined offering faction blocked", run: testUnjoinedFaction },
    { name: "eligible faction tie-break", run: testFactionTieBreak },
    { name: "insufficient reputation blocked", run: testInsufficientReputation },
    { name: "unknown reputation partial", run: testUnknownReputation },
    { name: "unknown price partial", run: testUnknownPrice },
    { name: "exact budget planned", run: testExactBudget },
    { name: "one below budget unaffordable", run: testInsufficientBudget },
    { name: "reserve consumes budget", run: testReserve },
    { name: "sequential price escalation", run: testSequentialEscalation },
    { name: "non-repeatable duplicate multiplicity invalid", run: testNonRepeatableMultiplicity },
    { name: "repeatable NeuroFlux multiplicity", run: testNeuroFluxMultiplicity },
    { name: "Shadows of Anarchy price isolation", run: testShadowsOfAnarchyPricing },
    { name: "reordered inputs deterministic", run: testDeterminism },
    { name: "negative price invalid", run: testNegativePrice },
    { name: "negative reserve invalid", run: testNegativeReserve },
    { name: "unexpected pricing failure", run: testUnexpectedFailure },
  ];
  let failures = 0;

  for (const test of tests) {
    try {
      const detail = test.run();
      ns.tprint(`[TEST][PASS] augmentation-purchase-planner: ${test.name} | ${detail}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] augmentation-purchase-planner: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} augmentation purchase planner test(s) failed.`);
  }

  ns.tprint(`[TEST] Augmentation purchase planner: ${tests.length}/${tests.length} PASS.`);
}

function testInstalledSatisfied(): string {
  const result = plan(
    snapshot({ augmentations: [augmentation("A", { installedCount: 1 })] }),
    [target("A")]
  );
  assertStatus(result, "nothing-to-plan");
  assertEqual(requirePlan(result).targetsAlreadySatisfied.length, 1, "Expected satisfied target.");
  return result.explanation;
}

function testPurchasedSatisfied(): string {
  const result = plan(
    snapshot({ augmentations: [augmentation("A", { purchasedCount: 1 })] }),
    [target("A")]
  );
  assertStatus(result, "nothing-to-plan");
  assertEqual(requirePlan(result).purchases.length, 0, "Purchased ownership must prevent another purchase.");
  return result.explanation;
}

function testDirectTarget(): string {
  const result = plan(snapshot({ augmentations: [augmentation("A")] }), [target("A")], 100);
  assertStatus(result, "planned");
  const purchase = requirePlan(result).purchases[0];
  assertEqual(purchase?.selectedFaction, "Faction A", "Expected offering faction.");
  assertEqual(purchase?.ownershipAfter, 1, "Expected projected ownership.");
  return result.explanation;
}

function testMultiLevelPrerequisites(): string {
  const result = plan(snapshot({ augmentations: [
    augmentation("C", { prerequisites: ["B"] }),
    augmentation("A"),
    augmentation("B", { prerequisites: ["A"] }),
  ] }), [target("C")], 1_000);
  assertStatus(result, "planned");
  assertEqual(purchaseNames(result), "A,B,C", "Expected dependency order.");
  return purchaseNames(result);
}

function testSharedPrerequisite(): string {
  const result = plan(snapshot({ augmentations: [
    augmentation("C", { prerequisites: ["A"] }),
    augmentation("B", { prerequisites: ["A"] }),
    augmentation("A"),
  ] }), [target("C"), target("B")], 10_000);
  assertStatus(result, "planned");
  assertEqual(requirePlan(result).purchases.filter((purchase) => purchase.augmentationName === "A").length, 1, "Shared prerequisite must be purchased once.");
  assertEqual(requirePlan(result).purchases[0]?.targetIds.join(","), "target:B,target:C", "Shared prerequisite must retain both target links.");
  return purchaseNames(result);
}

function testPrerequisiteCycle(): string {
  const result = plan(snapshot({ augmentations: [
    augmentation("A", { prerequisites: ["B"] }),
    augmentation("B", { prerequisites: ["C"] }),
    augmentation("C", { prerequisites: ["A"] }),
  ] }), [target("C")]);
  assertStatus(result, "invalid");
  assertEqual(result.errors[0]?.code, "prerequisite-cycle", "Expected cycle diagnostic.");
  return result.errors[0]?.message ?? "cycle";
}

function testUnknownPrerequisites(): string {
  const result = plan(snapshot({ augmentations: [augmentation("A", { prerequisites: null })] }), [target("A")]);
  assertStatus(result, "partial");
  assertEqual(requirePlan(result).unknownFacts[0]?.code, "unknown-prerequisites", "Expected unknown prerequisite fact.");
  return result.explanation;
}

function testPrerequisitesDisabled(): string {
  const result = plan(snapshot({ augmentations: [
    augmentation("A"),
    augmentation("B", { prerequisites: ["A"] }),
  ] }), [target("B", { includePrerequisites: false })]);
  assertStatus(result, "blocked");
  assertEqual(result.errors.some((issue) => issue.code === "prerequisite-inclusion-disabled"), true, "Expected disabled inclusion diagnostic.");
  return result.explanation;
}

function testUnjoinedFaction(): string {
  const result = plan(snapshot({
    augmentations: [augmentation("A", { factions: ["Faction B"] })],
    joinedFactions: ["Faction A"],
  }), [target("A")]);
  assertStatus(result, "blocked");
  assertEqual(result.errors[0]?.code, "no-eligible-offering-faction", "Expected joined faction blocker.");
  return result.explanation;
}

function testFactionTieBreak(): string {
  const result = plan(snapshot({
    augmentations: [augmentation("A", { factions: ["Faction B", "Faction A"] })],
    joinedFactions: ["Faction B", "Faction A"],
    factionReputations: { "Faction A": 100, "Faction B": 100 },
  }), [target("A")]);
  assertStatus(result, "planned");
  assertEqual(requirePlan(result).purchases[0]?.selectedFaction, "Faction A", "Expected alphabetical faction tie-break.");
  return "Faction A selected";
}

function testInsufficientReputation(): string {
  const result = plan(snapshot({
    augmentations: [augmentation("A", { reputationRequired: 101 })],
    factionReputations: { "Faction A": 100 },
  }), [target("A")]);
  assertStatus(result, "blocked");
  assertEqual(result.errors[0]?.code, "insufficient-faction-reputation", "Expected reputation blocker.");
  return result.explanation;
}

function testUnknownReputation(): string {
  const result = plan(snapshot({
    augmentations: [augmentation("A")],
    factionReputations: { "Faction A": null },
  }), [target("A")]);
  assertStatus(result, "partial");
  assertEqual(result.errors[0]?.code, "unknown-faction-reputation", "Expected unknown reputation fact.");
  return result.explanation;
}

function testUnknownPrice(): string {
  const result = plan(snapshot({ augmentations: [augmentation("A", { price: null })] }), [target("A")]);
  assertStatus(result, "partial");
  assertEqual(requirePlan(result).purchases.length, 0, "Unknown price must not produce executable purchase.");
  return result.explanation;
}

function testExactBudget(): string {
  const result = plan(snapshot({ augmentations: [augmentation("A", { price: 100 })] }), [target("A")], 100);
  assertStatus(result, "planned");
  assertEqual(requirePlan(result).projectedRemainingBudget, 0, "Exact budget should leave zero.");
  return result.explanation;
}

function testInsufficientBudget(): string {
  const result = plan(snapshot({ augmentations: [augmentation("A", { price: 100 })] }), [target("A")], 99);
  assertStatus(result, "unaffordable");
  assertEqual(requirePlan(result).purchases.length, 1, "Unaffordable result should preserve the complete structural sequence.");
  return result.explanation;
}

function testReserve(): string {
  const result = plan(snapshot({ augmentations: [augmentation("A", { price: 1 })] }), [target("A")], 100, 100);
  assertStatus(result, "unaffordable");
  assertEqual(requirePlan(result).spendableBudget, 0, "Reserve must consume the full budget.");
  return result.explanation;
}

function testSequentialEscalation(): string {
  const result = plan(snapshot({ augmentations: [
    augmentation("B", { price: 100 }),
    augmentation("A", { price: 100 }),
  ] }), [target("B"), target("A")], 290);
  assertStatus(result, "planned");
  const purchases = requirePlan(result).purchases;
  assertEqual(purchases[0]?.projectedPrice, 100, "First price should be observed price.");
  assertEqual(purchases[1]?.projectedPrice, 190, "Second price should include 1.9 escalation.");
  return purchases.map((purchase) => purchase.projectedPrice).join(",");
}

function testNonRepeatableMultiplicity(): string {
  const result = plan(snapshot({ augmentations: [augmentation("A")] }), [target("A", { desiredFinalCount: 2 })]);
  assertStatus(result, "invalid");
  assertEqual(result.errors.some((issue) => issue.code === "non-repeatable-multiplicity"), true, "Expected non-repeatable multiplicity diagnostic.");
  return result.explanation;
}

function testNeuroFluxMultiplicity(): string {
  const result = plan(snapshot({ augmentations: [augmentation("NeuroFlux Governor", {
    price: 100,
    reputationRequired: 10,
    installedCount: 5,
    purchasedCount: 1,
    repeatable: true,
  })], factionReputations: { "Faction A": 1_000 } }), [target("NeuroFlux Governor", { desiredFinalCount: 8 })], 1_000);
  assertStatus(result, "planned");
  const purchases = requirePlan(result).purchases;
  assertEqual(purchases.length, 2, "Expected two remaining NeuroFlux copies.");
  assertEqual(`${purchases[0]?.ownershipBefore}->${purchases[0]?.ownershipAfter}`, "6->7", "Expected first ownership transition.");
  assertEqual(`${purchases[1]?.ownershipBefore}->${purchases[1]?.ownershipAfter}`, "7->8", "Expected second ownership transition.");
  assertApprox(purchases[1]?.projectedPrice ?? 0, 216.6, "Expected queued and NeuroFlux level escalation.");
  assertApprox(purchases[1]?.reputationRequired ?? 0, 11.4, "Expected NeuroFlux reputation escalation.");
  return purchases.map((purchase) => purchase.projectedPrice).join(",");
}

function testShadowsOfAnarchyPricing(): string {
  const result = plan(snapshot({ augmentations: [
    augmentation("SoA - Chaos of Dionysus", { price: 20 }),
    augmentation("SoA - Beauty of Aphrodite", { price: 10 }),
    augmentation("Zeta", { price: 30 }),
  ] }), [target("Zeta"), target("SoA - Chaos of Dionysus"), target("SoA - Beauty of Aphrodite")], 1_000);
  assertStatus(result, "planned");
  const purchases = requirePlan(result).purchases;
  assertEqual(purchases[0]?.projectedPrice, 10, "First SoA price should be observed.");
  assertEqual(purchases[1]?.projectedPrice, 140, "Second SoA price should use x7.");
  assertEqual(purchases[2]?.projectedPrice, 30, "SoA purchases must not increase standard prices.");
  return purchases.map((purchase) => purchase.projectedPrice).join(",");
}

function testDeterminism(): string {
  const inputs = [
    augmentation("C", { prerequisites: ["A"] }),
    augmentation("B", { prerequisites: ["A"], factions: ["Faction B", "Faction A"] }),
    augmentation("A"),
  ];
  const first = plan(snapshot({ augmentations: inputs }), [target("C"), target("B")], 10_000);
  const second = plan(snapshot({ augmentations: [...inputs].reverse(), reverseCollections: true }), [target("B"), target("C")], 10_000);
  assertEqual(JSON.stringify(first), JSON.stringify(second), "Semantically reordered input must produce deeply equivalent output.");
  return requirePlan(first).planId;
}

function testNegativePrice(): string {
  const result = plan(snapshot({ augmentations: [augmentation("A", { price: -1 })] }), [target("A")]);
  assertStatus(result, "invalid");
  return result.explanation;
}

function testNegativeReserve(): string {
  const snap = snapshot({ augmentations: [augmentation("A")] });
  const result = new AugmentationPurchasePlanner().plan(snap, request(snap, [target("A")], 100, -1));
  assertStatus(result, "invalid");
  return result.explanation;
}

function testUnexpectedFailure(): string {
  const throwingModel: AugmentationPricingModel = {
    project: () => {
      throw new Error("synthetic pricing failure");
    },
    advance: (state) => state,
  };
  const snap = snapshot({ augmentations: [augmentation("A")] });
  const result = new AugmentationPurchasePlanner(throwingModel).plan(snap, request(snap, [target("A")], 100));
  assertStatus(result, "failed");
  assertEqual(result.errors[0]?.message, "synthetic pricing failure", "Expected original failure diagnostic.");
  return result.explanation;
}

function plan(
  snap: AugmentationSnapshot,
  targets: readonly AugmentationPurchaseTarget[],
  availableMoney = 1_000,
  financialReserve = 0
): AugmentationPurchasePlanningResult {
  return new AugmentationPurchasePlanner().plan(
    snap,
    request(snap, targets, availableMoney, financialReserve)
  );
}

function request(
  snap: AugmentationSnapshot,
  targets: readonly AugmentationPurchaseTarget[],
  availableMoney: number,
  financialReserve = 0
): AugmentationPurchasePlanningRequest {
  return Object.freeze({
    snapshotObservedAt: snap.observedAt,
    targets: Object.freeze([...targets]),
    availableMoney,
    financialReserve,
    pricing: BITBURNER_3_0_1_PRICING_DEFAULTS,
  });
}

function target(name: string, overrides: Partial<AugmentationPurchaseTarget> = {}): AugmentationPurchaseTarget {
  return Object.freeze({
    name,
    desiredFinalCount: overrides.desiredFinalCount ?? 1,
    includePrerequisites: overrides.includePrerequisites ?? true,
    acceptableFactions: overrides.acceptableFactions,
    targetId: overrides.targetId,
  });
}

function augmentation(name: string, overrides: Omit<AugmentationInput, "name"> = {}): AugmentationInput {
  return {
    name,
    factions: overrides.factions ?? ["Faction A"],
    price: overrides.price === undefined ? 100 : overrides.price,
    reputationRequired: overrides.reputationRequired === undefined ? 10 : overrides.reputationRequired,
    prerequisites: overrides.prerequisites === undefined ? [] : overrides.prerequisites,
    installedCount: overrides.installedCount ?? 0,
    purchasedCount: overrides.purchasedCount ?? 0,
    repeatable: overrides.repeatable ?? false,
  };
}

function snapshot(options: SnapshotOptions): AugmentationSnapshot {
  const joinedFactions = options.joinedFactions ?? ["Faction A"];
  const defaultReputations = Object.fromEntries(joinedFactions.map((faction) => [faction, 100]));
  const reputationByFaction = options.factionReputations ?? defaultReputations;
  const augmentations = options.augmentations.map((input): AugmentationObservation => Object.freeze({
    name: input.name,
    offeredByFactions: Object.freeze([...(input.factions ?? [])]),
    price: input.price === undefined ? 100 : input.price,
    reputationRequired: input.reputationRequired === undefined ? 10 : input.reputationRequired,
    prerequisites: input.prerequisites === null
      ? null
      : Object.freeze([...(input.prerequisites ?? [])]),
    installedCount: input.installedCount ?? 0,
    purchasedCount: input.purchasedCount ?? 0,
    repeatable: input.repeatable ?? false,
    observableLevel: input.repeatable
      ? (input.installedCount ?? 0) + (input.purchasedCount ?? 0)
      : null,
    unavailableFacts: Object.freeze([]),
    warnings: Object.freeze([]),
  }));
  const factionReputations = Object.entries(reputationByFaction).map(([faction, reputation]): AugmentationFactionReputationObservation => Object.freeze({
    faction,
    reputation,
    warnings: Object.freeze([]),
  }));
  const warnings = Object.freeze([...(options.warnings ?? [])]);
  const capabilities = capabilitiesAvailable();
  const installed = augmentations
    .filter((entry) => entry.installedCount > 0)
    .map((entry) => Object.freeze({ name: entry.name, count: entry.installedCount }));
  const purchased = augmentations
    .filter((entry) => entry.purchasedCount > 0)
    .map((entry) => Object.freeze({ name: entry.name, count: entry.purchasedCount }));
  const offers = joinedFactions.map((faction) => Object.freeze({
    faction,
    augmentations: Object.freeze(augmentations.filter((entry) => entry.offeredByFactions.includes(faction)).map((entry) => entry.name)),
  }));
  const maybeReverse = <T>(values: readonly T[]): readonly T[] => Object.freeze(options.reverseCollections ? [...values].reverse() : [...values]);

  return Object.freeze({
    observedAt: OBSERVED_AT,
    capabilities: maybeReverse(capabilities),
    joinedFactions: maybeReverse(joinedFactions),
    factionReputations: maybeReverse(factionReputations),
    installedAugmentations: maybeReverse(installed),
    purchasedAugmentations: maybeReverse(purchased),
    factionOffers: maybeReverse(offers),
    augmentations: maybeReverse(augmentations),
    warnings,
  });
}

function capabilitiesAvailable(): readonly AugmentationCapabilityObservation[] {
  const names: readonly AugmentationCapability[] = [
    "singularity",
    "installed-augmentations",
    "purchased-augmentations",
    "joined-factions",
    "faction-offers",
    "faction-reputation",
    "augmentation-price",
    "augmentation-reputation",
    "augmentation-prerequisites",
  ];
  return Object.freeze(names.map((capability) => Object.freeze({
    capability,
    status: "available" as const,
    explanation: `${capability} available`,
  })));
}

function requirePlan(result: AugmentationPurchasePlanningResult) {
  if (!result.plan) throw new Error(`Expected plan for ${result.status}.`);
  return result.plan;
}

function purchaseNames(result: AugmentationPurchasePlanningResult): string {
  return requirePlan(result).purchases.map((purchase) => purchase.augmentationName).join(",");
}

function assertStatus(result: AugmentationPurchasePlanningResult, expected: AugmentationPurchasePlanningResult["status"]): void {
  assertEqual(result.status, expected, `Expected status ${expected}. Errors: ${result.errors.map((error) => error.message).join(" | ")}`);
}

function assertApprox(actual: number, expected: number, message: string): void {
  if (Math.abs(actual - expected) > 1e-9) {
    throw new Error(`${message} Expected ${expected}, got ${actual}.`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
  }
}
