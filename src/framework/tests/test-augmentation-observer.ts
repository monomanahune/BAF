import type { NS } from "@ns";
import { AugmentationObserver } from "../augmentations/augmentation-observer";
import {
  type AugmentationCapability,
  type AugmentationCapabilityObservation,
  type AugmentationObservationResult,
  type AugmentationRepository,
  type AugmentationRepositoryReadResult,
} from "../augmentations/augmentation-observation";

type TestCase = {
  readonly name: string;
  readonly run: () => string;
};

const OBSERVED_AT = 12345;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "complete observation", run: runCompleteObservationTest },
    { name: "available empty observation", run: runAvailableEmptyObservationTest },
    { name: "multi-faction offer merge", run: runMultiFactionMergeTest },
    { name: "installed vs purchased", run: runInstalledPurchasedTest },
    { name: "purchased derivation requires installed facts", run: runPurchasedDerivationRequiresInstalledTest },
    { name: "repeatable multiplicity", run: runRepeatableMultiplicityTest },
    { name: "deterministic sorting", run: runDeterministicSortingTest },
    { name: "partial observation preserves facts", run: runPartialObservationTest },
    { name: "faction reputation observation", run: runFactionReputationTest },
    { name: "unknown faction reputation", run: runUnknownFactionReputationTest },
    { name: "singularity unavailable", run: runUnavailableTest },
    { name: "non-fatal read failure", run: runNonFatalReadFailureTest },
    { name: "fundamental failure", run: runFundamentalFailureTest },
    { name: "inconsistent ownership failure", run: runInconsistentOwnershipTest },
    { name: "unknown values remain null", run: runUnknownValuesTest },
    { name: "diagnostics preserved", run: runDiagnosticsTest },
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

function runAvailableEmptyObservationTest(): string {
  const result = observe(fakeRepository({
    installed: [],
    ownedWithPurchased: [],
    factions: [],
    offers: {},
  }));
  const snapshot = requireSnapshot(result);

  assertEqual(result.status, "complete", "Expected complete empty observation.");
  assertEqual(snapshot.augmentations.length, 0, "Expected no augmentations.");
  assertEqual(snapshot.joinedFactions.length, 0, "Expected no joined factions.");
  assertEqual(result.warnings.length, 0, "Expected no warnings.");
  return "empty collections were observed as available";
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

function runPurchasedDerivationRequiresInstalledTest(): string {
  const result = observe(fakeRepository({
    installedUnavailable: true,
  }));
  const snapshot = requireSnapshot(result);

  assertEqual(result.status, "partial", "Expected partial result.");
  assertEqual(snapshot.purchasedAugmentations.length, 0, "Expected no derived purchased observations.");
  assertEqual(result.warnings.some((warning) => warning.capability === "installed-augmentations"), true, "Expected missing installed warning.");
  return "purchased ownership was not derived from incomplete source observations";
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

function runFactionReputationTest(): string {
  const snapshot = requireSnapshot(observe());

  assertEqual(snapshot.factionReputations.map((entry) => `${entry.faction}:${entry.reputation}`).join(","), "Faction A:250,Faction B:50", "Expected sorted faction reputation observations.");
  return "joined faction reputation was preserved";
}

function runUnknownFactionReputationTest(): string {
  const result = observe(fakeRepository({
    factionReputationErrors: new Set(["Faction B"]),
  }));
  const snapshot = requireSnapshot(result);
  const faction = snapshot.factionReputations.find((entry) => entry.faction === "Faction B");

  assertEqual(result.status, "partial", "Expected partial result.");
  assertEqual(faction?.reputation, null, "Expected unknown faction reputation.");
  assertEqual(faction?.warnings.length, 1, "Expected local faction warning.");
  return "unknown faction reputation remained explicit";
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

function runNonFatalReadFailureTest(): string {
  const result = observe(fakeRepository({
    offerErrors: new Set(["Faction A"]),
  }));

  assertEqual(result.status, "partial", "Expected partial result.");
  assertEqual(result.snapshot !== null, true, "Expected reliable partial snapshot.");
  assertEqual(result.warnings.some((warning) => warning.capability === "faction-offers"), true, "Expected offer warning.");
  return result.explanation;
}

function runFundamentalFailureTest(): string {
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

function runInconsistentOwnershipTest(): string {
  const result = observe(fakeRepository({
    installed: ["Aug A", "Aug A"],
    ownedWithPurchased: ["Aug A"],
  }));

  assertEqual(result.status, "failed", "Expected failed result.");
  assertEqual(result.snapshot, null, "Expected no snapshot.");
  assertEqual(result.errors[0]?.subject, "Aug A", "Expected Aug A ownership error.");
  return result.errors[0]?.message ?? result.explanation;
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

function runDiagnosticsTest(): string {
  const result = observe(fakeRepository({
    priceUnavailable: new Set(["Aug B"]),
    reputationErrors: new Set(["Aug B"]),
  }));
  const augmentation = requireAugmentation(result, "Aug B");

  assertEqual(result.status, "partial", "Expected partial diagnostics.");
  assertEqual(result.warnings.some((warning) => warning.kind === "capability-unavailable"), true, "Expected unavailable diagnostic.");
  assertEqual(result.warnings.some((warning) => warning.kind === "unexpected-error"), true, "Expected failed diagnostic.");
  assertEqual(augmentation.unavailableFacts.includes("augmentation-price"), true, "Expected unavailable price fact.");
  assertEqual(augmentation.unavailableFacts.includes("augmentation-reputation"), true, "Expected failed reputation fact.");
  return "warnings and unavailable facts preserved";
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
  readonly installedUnavailable?: boolean;
  readonly installed?: readonly string[];
  readonly ownedWithPurchased?: readonly string[];
  readonly factions?: readonly string[];
  readonly offers?: Readonly<Record<string, readonly string[]>>;
  readonly offerErrors?: ReadonlySet<string>;
  readonly factionReputationErrors?: ReadonlySet<string>;
  readonly factionReputationUnavailable?: ReadonlySet<string>;
  readonly priceErrors?: ReadonlySet<string>;
  readonly priceUnavailable?: ReadonlySet<string>;
  readonly reputationErrors?: ReadonlySet<string>;
  readonly reputationUnavailable?: ReadonlySet<string>;
  readonly prerequisiteErrors?: ReadonlySet<string>;
  readonly prerequisiteUnavailable?: ReadonlySet<string>;
}

function fakeRepository(options: FakeRepositoryOptions = {}): AugmentationRepository {
  const singularityAvailable = options.singularityAvailable ?? true;
  const installed = options.installed ?? ["NeuroFlux Governor", "Aug A", "NeuroFlux Governor"];
  const ownedWithPurchased = options.ownedWithPurchased ?? [
    "NeuroFlux Governor",
    "Aug A",
    "NeuroFlux Governor",
    "Aug A",
    "NeuroFlux Governor",
  ];
  const factions = options.factions ?? ["Faction B", "Faction A"];
  const offers: Readonly<Record<string, readonly string[]>> = options.offers ?? {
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
  const factionReputation: Record<string, number> = {
    "Faction A": 250,
    "Faction B": 50,
  };
  const prerequisites: Record<string, string[]> = {
    "Aug A": [],
    "Aug B": ["Aug A"],
    "NeuroFlux Governor": [],
  };

  return {
    getCapabilities: () => capabilities(singularityAvailable),
    getInstalledAugmentations: () => options.installedUnavailable
      ? unavailable("installed-augmentations", "installed-augmentations unavailable.")
      : readAvailable(singularityAvailable, "installed-augmentations", installed),
    getOwnedAugmentationsIncludingPurchased: () => readAvailable(singularityAvailable, "purchased-augmentations", ownedWithPurchased),
    getJoinedFactions: () => available(factions),
    getFactionReputation: (faction: string) => {
      if (options.factionReputationUnavailable?.has(faction)) {
        return unavailable("faction-reputation", `No faction reputation capability for ${faction}.`, faction);
      }

      if (options.factionReputationErrors?.has(faction)) {
        return failed("faction-reputation", `No faction reputation for ${faction}.`, faction);
      }

      return available(factionReputation[faction] ?? 0);
    },
    getAugmentationsFromFaction: (faction: string) => {
      if (options.offerErrors?.has(faction)) {
        return failed("faction-offers", `Offer read failed for ${faction}.`, faction);
      }

      return readAvailable(singularityAvailable, "faction-offers", offers[faction] ?? [], faction);
    },
    getAugmentationPrice: (name: string) => {
      if (options.priceUnavailable?.has(name)) {
        return unavailable("augmentation-price", `No price capability for ${name}.`, name);
      }

      if (options.priceErrors?.has(name)) {
        return failed("augmentation-price", `No price for ${name}.`, name);
      }

      return available(prices[name]);
    },
    getAugmentationReputationRequirement: (name: string) => {
      if (options.reputationUnavailable?.has(name)) {
        return unavailable("augmentation-reputation", `No reputation capability for ${name}.`, name);
      }

      if (options.reputationErrors?.has(name)) {
        return failed("augmentation-reputation", `No reputation for ${name}.`, name);
      }

      return available(reputation[name]);
    },
    getAugmentationPrerequisites: (name: string) => {
      if (options.prerequisiteUnavailable?.has(name)) {
        return unavailable("augmentation-prerequisites", `No prerequisites capability for ${name}.`, name);
      }

      if (options.prerequisiteErrors?.has(name)) {
        return failed("augmentation-prerequisites", `No prerequisites for ${name}.`, name);
      }

      return available(prerequisites[name]);
    },
  };
}

function readAvailable<T>(
  available: boolean,
  capability: AugmentationCapability,
  value: readonly T[],
  subject?: string
): AugmentationRepositoryReadResult<readonly T[]> {
  if (!available) {
    return unavailable(capability, `${capability} unavailable.`, subject);
  }

  return {
    status: "available",
    value,
  };
}

function available<T>(value: T): AugmentationRepositoryReadResult<T> {
  return {
    status: "available",
    value,
  };
}

function unavailable<T>(
  capability: AugmentationCapability,
  message: string,
  subject?: string
): AugmentationRepositoryReadResult<T> {
  return {
    status: "unavailable",
    issue: {
      kind: "capability-unavailable",
      capability,
      subject,
      message,
    },
  };
}

function failed<T>(
  capability: AugmentationCapability,
  message: string,
  subject?: string
): AugmentationRepositoryReadResult<T> {
  return {
    status: "failed",
    issue: {
      kind: "unexpected-error",
      capability,
      subject,
      message,
    },
  };
}

function capabilities(available: boolean): readonly AugmentationCapabilityObservation[] {
  const status = available ? "available" : "unavailable";

  return [
    capability("singularity", status),
    capability("installed-augmentations", status),
    capability("purchased-augmentations", status),
    capability("joined-factions", "available"),
    capability("faction-offers", status),
    capability("faction-reputation", status),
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
    result.snapshot?.factionReputations.map((entry) => `${entry.faction}:${entry.reputation ?? "unknown"}`).join(",") ?? "none",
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
