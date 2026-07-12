import type { NS } from "@ns";
import { AugmentationObserver } from "../augmentations/augmentation-observer";
import {
  AugmentationRepositoryReadError,
  type AugmentationCapability,
  type AugmentationCapabilityObservation,
  type AugmentationObservationResult,
  type AugmentationRepository,
} from "../augmentations/augmentation-observation";

type TestCase = {
  readonly name: string;
  readonly run: () => string;
};

const OBSERVED_AT = 12345;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "complete observation", run: runCompleteObservationTest },
    { name: "multi-faction offer merge", run: runMultiFactionMergeTest },
    { name: "installed vs purchased", run: runInstalledPurchasedTest },
    { name: "repeatable multiplicity", run: runRepeatableMultiplicityTest },
    { name: "deterministic sorting", run: runDeterministicSortingTest },
    { name: "partial observation preserves facts", run: runPartialObservationTest },
    { name: "singularity unavailable", run: runUnavailableTest },
    { name: "unexpected failure", run: runUnexpectedFailureTest },
    { name: "unknown values remain null", run: runUnknownValuesTest },
    { name: "reproducible result", run: runReproducibilityTest },
  ];
  let failures = 0;

  for (const test of tests) {
    try {
      const reason = test.run();
      ns.tprint(`[TEST][PASS] augmentation-observer: ${test.name} | ${reason}`);
    } catch (error) {
      failures++;
      const message = error instanceof Error ? error.message : String(error);
      ns.tprint(`[TEST][FAIL] augmentation-observer: ${test.name} | ${message}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} augmentation observer test(s) failed.`);
  }

  ns.tprint(`[TEST] Augmentation observer: ${tests.length}/${tests.length} PASS.`);
}

function runCompleteObservationTest(): string {
  const result = observe();

  assertEqual(result.status, "complete", "Expected complete result.");
  assertEqual(result.snapshot?.augmentations.length, 3, "Expected three augmentations.");
  assertEqual(result.warnings.length, 0, "Expected no warnings.");
  return result.explanation;
}

function runMultiFactionMergeTest(): string {
  const result = observe();
  const augmentation = requireAugmentation(result, "Aug A");

  assertEqual(augmentation.offeredByFactions.join(","), "Faction A,Faction B", "Expected merged sorted factions.");
  assertEqual(augmentation.price, 100, "Expected price.");
  return augmentation.offeredByFactions.join(", ");
}

function runInstalledPurchasedTest(): string {
  const result = observe();
  const augmentation = requireAugmentation(result, "Aug A");

  assertEqual(augmentation.installedCount, 1, "Expected installed count.");
  assertEqual(augmentation.purchasedCount, 1, "Expected purchased-not-installed count.");
  return `installed=${augmentation.installedCount} purchased=${augmentation.purchasedCount}`;
}

function runRepeatableMultiplicityTest(): string {
  const result = observe();
  const nfg = requireAugmentation(result, "NeuroFlux Governor");

  assertEqual(nfg.repeatable, true, "Expected NeuroFlux to be repeatable.");
  assertEqual(nfg.installedCount, 2, "Expected installed NFG multiplicity.");
  assertEqual(nfg.purchasedCount, 1, "Expected purchased NFG multiplicity.");
  assertEqual(nfg.observableLevel, 3, "Expected observable NFG level.");
  return `level=${nfg.observableLevel}`;
}

function runDeterministicSortingTest(): string {
  const result = observe();
  const snapshot = requireSnapshot(result);

  assertEqual(snapshot.joinedFactions.join(","), "Faction A,Faction B", "Expected sorted factions.");
  assertEqual(snapshot.augmentations.map((augmentation) => augmentation.name).join(","), "Aug A,Aug B,NeuroFlux Governor", "Expected sorted augmentations.");
  assertEqual(requireAugmentation(result, "Aug B").prerequisites?.join(","), "Aug A", "Expected sorted prerequisites.");
  return snapshot.augmentations.map((augmentation) => augmentation.name).join(", ");
}

function runPartialObservationTest(): string {
  const result = observe(fakeRepository({
    priceErrors: new Set(["Aug B"]),
  }));
  const augmentation = requireAugmentation(result, "Aug B");

  assertEqual(result.status, "partial", "Expected partial result.");
  assertEqual(augmentation.price, null, "Expected unknown price.");
  assertEqual(augmentation.reputationRequired, 200, "Expected reliable reputation.");
  assertEqual(result.warnings.length > 0, true, "Expected warning.");
  return result.explanation;
}

function runUnavailableTest(): string {
  const result = observe(fakeRepository({
    singularityAvailable: false,
  }));

  assertEqual(result.status, "unavailable", "Expected unavailable result.");
  assertEqual(result.snapshot, null, "Expected no snapshot.");
  assertEqual(result.errors[0]?.kind, "capability-unavailable", "Expected capability error.");
  return result.explanation;
}

function runUnexpectedFailureTest(): string {
  const repository = fakeRepository();
  repository.getCapabilities = () => {
    throw new Error("capabilities exploded");
  };
  const result = observe(repository);

  assertEqual(result.status, "failed", "Expected failed result.");
  assertEqual(result.snapshot, null, "Expected no snapshot.");
  assertEqual(result.errors[0]?.kind, "unexpected-error", "Expected unexpected error.");
  return result.explanation;
}

function runUnknownValuesTest(): string {
  const result = observe(fakeRepository({
    priceErrors: new Set(["Aug B"]),
    reputationErrors: new Set(["Aug B"]),
    prerequisiteErrors: new Set(["Aug B"]),
  }));
  const augmentation = requireAugmentation(result, "Aug B");

  assertEqual(augmentation.price, null, "Expected unknown price null.");
  assertEqual(augmentation.reputationRequired, null, "Expected unknown reputation null.");
  assertEqual(augmentation.prerequisites, null, "Expected unknown prerequisites null.");
  assertEqual([...augmentation.unavailableFacts].sort().join(","), "augmentation-prerequisites,augmentation-price,augmentation-reputation", "Expected unavailable facts.");
  return "unknown facts preserved as null";
}

function runReproducibilityTest(): string {
  const first = observe();
  const second = observe();

  assertEqual(signature(first), signature(second), "Expected reproducible result.");
  return signature(first);
}

function observe(repository: AugmentationRepository = fakeRepository()): AugmentationObservationResult {
  return new AugmentationObserver(repository).observe({ observedAt: OBSERVED_AT });
}

interface FakeRepositoryOptions {
  readonly singularityAvailable?: boolean;
  readonly priceErrors?: ReadonlySet<string>;
  readonly reputationErrors?: ReadonlySet<string>;
  readonly prerequisiteErrors?: ReadonlySet<string>;
}

function fakeRepository(options: FakeRepositoryOptions = {}): AugmentationRepository {
  const singularityAvailable = options.singularityAvailable ?? true;
  const installed = ["NeuroFlux Governor", "Aug A", "NeuroFlux Governor"];
  const ownedWithPurchased = [
    "NeuroFlux Governor",
    "Aug A",
    "NeuroFlux Governor",
    "Aug A",
    "NeuroFlux Governor",
  ];
  const factions = ["Faction B", "Faction A"];
  const offers: Record<string, string[]> = {
    "Faction B": ["Aug A", "NeuroFlux Governor"],
    "Faction A": ["Aug B", "Aug A"],
  };
  const prices: Record<string, number> = {
    "Aug A": 100,
    "Aug B": 200,
    "NeuroFlux Governor": 300,
  };
  const reputation: Record<string, number> = {
    "Aug A": 10,
    "Aug B": 200,
    "NeuroFlux Governor": 500,
  };
  const prerequisites: Record<string, string[]> = {
    "Aug A": [],
    "Aug B": ["Aug A"],
    "NeuroFlux Governor": [],
  };

  return {
    getCapabilities: () => capabilities(singularityAvailable),
    getInstalledAugmentations: () => requireAvailable(singularityAvailable, "installed-augmentations", installed),
    getOwnedAugmentationsIncludingPurchased: () => requireAvailable(singularityAvailable, "purchased-augmentations", ownedWithPurchased),
    getJoinedFactions: () => factions,
    getAugmentationsFromFaction: (faction: string) => requireAvailable(singularityAvailable, "faction-offers", offers[faction] ?? [], faction),
    getAugmentationPrice: (name: string) => {
      if (options.priceErrors?.has(name)) {
        throw new AugmentationRepositoryReadError("partial-data", "augmentation-price", `No price for ${name}.`, name);
      }

      return prices[name];
    },
    getAugmentationReputationRequirement: (name: string) => {
      if (options.reputationErrors?.has(name)) {
        throw new AugmentationRepositoryReadError("partial-data", "augmentation-reputation", `No reputation for ${name}.`, name);
      }

      return reputation[name];
    },
    getAugmentationPrerequisites: (name: string) => {
      if (options.prerequisiteErrors?.has(name)) {
        throw new AugmentationRepositoryReadError("partial-data", "augmentation-prerequisites", `No prerequisites for ${name}.`, name);
      }

      return prerequisites[name];
    },
  };
}

function requireAvailable<T>(
  available: boolean,
  capability: AugmentationCapability,
  value: readonly T[],
  subject?: string
): readonly T[] {
  if (!available) {
    throw new AugmentationRepositoryReadError(
      "capability-unavailable",
      capability,
      `${capability} unavailable.`,
      subject
    );
  }

  return value;
}

function capabilities(available: boolean): readonly AugmentationCapabilityObservation[] {
  const status = available ? "available" : "unavailable";

  return [
    capability("singularity", status),
    capability("installed-augmentations", status),
    capability("purchased-augmentations", status),
    capability("joined-factions", "available"),
    capability("faction-offers", status),
    capability("augmentation-price", status),
    capability("augmentation-reputation", status),
    capability("augmentation-prerequisites", status),
  ];
}

function capability(
  name: AugmentationCapability,
  status: AugmentationCapabilityObservation["status"]
): AugmentationCapabilityObservation {
  return {
    capability: name,
    status,
    explanation: `${name} ${status}`,
  };
}

function requireSnapshot(result: AugmentationObservationResult) {
  if (!result.snapshot) {
    throw new Error("Expected snapshot.");
  }

  return result.snapshot;
}

function requireAugmentation(result: AugmentationObservationResult, name: string) {
  const augmentation = requireSnapshot(result).augmentations.find((entry) => entry.name === name);

  if (!augmentation) {
    throw new Error(`Expected augmentation ${name}.`);
  }

  return augmentation;
}

function signature(result: AugmentationObservationResult): string {
  return [
    result.status,
    result.observedAt,
    result.snapshot?.joinedFactions.join(",") ?? "none",
    result.snapshot?.installedAugmentations.map((entry) => `${entry.name}:${entry.count}`).join(",") ?? "none",
    result.snapshot?.purchasedAugmentations.map((entry) => `${entry.name}:${entry.count}`).join(",") ?? "none",
    result.snapshot?.augmentations.map((augmentation) => [
      augmentation.name,
      augmentation.offeredByFactions.join("+"),
      augmentation.price ?? "unknown",
      augmentation.reputationRequired ?? "unknown",
      augmentation.prerequisites?.join("+") ?? "unknown",
      augmentation.installedCount,
      augmentation.purchasedCount,
      augmentation.observableLevel ?? "unknown",
    ].join(":")).join("|") ?? "none",
    result.warnings.map((warning) => `${warning.capability}:${warning.subject}`).join(","),
    result.errors.map((error) => `${error.kind}:${error.capability}`).join(","),
  ].join("#");
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
  }
}
