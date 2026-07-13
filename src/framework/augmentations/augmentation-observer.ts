import {
  AugmentationRepositoryReadError,
  type AugmentationCapability,
  type AugmentationCapabilityObservation,
  type AugmentationFactionOfferObservation,
  type AugmentationFactionReputationObservation,
  type AugmentationObservation,
  type AugmentationObservationIssue,
  type AugmentationObservationIssueKind,
  type AugmentationObservationResult,
  type AugmentationOwnershipCount,
  type AugmentationRepository,
  type AugmentationRepositoryReadResult,
  type AugmentationSnapshot,
} from "./augmentation-observation";

export interface AugmentationObserverOptions {
  readonly observedAt?: number;
}

interface AugmentationDetail {
  readonly price: number | null;
  readonly reputationRequired: number | null;
  readonly prerequisites: readonly string[] | null;
  readonly unavailableFacts: readonly AugmentationCapability[];
  readonly warnings: readonly AugmentationObservationIssue[];
}

export class AugmentationObserver {
  constructor(private readonly repository: AugmentationRepository) {}

  observe(options: AugmentationObserverOptions = {}): AugmentationObservationResult {
    const observedAt = options.observedAt ?? Date.now();

    try {
      const capabilities = freezeCapabilities(this.repository.getCapabilities());

      if (isUnavailable(capabilities, "singularity")) {
        const unavailableIssue = issue(
          "capability-unavailable",
          "singularity",
          "Singularity augmentation observation is unavailable."
        );

        return createResult({
          status: "unavailable",
          observedAt,
          snapshot: null,
          capabilities,
          warnings: [],
          errors: [unavailableIssue],
          explanation: unavailableIssue.message,
        });
      }

      return this.observeWithCapabilities(observedAt, capabilities);
    } catch (error) {
      const failure = toIssue(error, "unexpected-error", undefined);

      return createResult({
        status: "failed",
        observedAt,
        snapshot: null,
        capabilities: [],
        warnings: [],
        errors: [failure],
        explanation: `Augmentation observation failed: ${failure.message}`,
      });
    }
  }

  private observeWithCapabilities(
    observedAt: number,
    capabilities: readonly AugmentationCapabilityObservation[]
  ): AugmentationObservationResult {
    const warnings: AugmentationObservationIssue[] = [];
    const errors: AugmentationObservationIssue[] = [];

    const installed = readArrayResult(
      this.repository.getInstalledAugmentations(),
      warnings
    );
    const ownedWithPurchased = readArrayResult(
      this.repository.getOwnedAugmentationsIncludingPurchased(),
      warnings
    );
    const joinedFactions = readArrayResult(
      this.repository.getJoinedFactions(),
      warnings
    );

    if (!installed && !ownedWithPurchased && !joinedFactions) {
      errors.push(issue(
        "unexpected-error",
        undefined,
        "No reliable augmentation facts could be read."
      ));

      return createResult({
        status: "failed",
        observedAt,
        snapshot: null,
        capabilities,
        warnings,
        errors,
        explanation: "Augmentation observation failed before a reliable snapshot could be produced.",
      });
    }

    const installedCounts = countNames(installed ?? []);
    const purchasedCountsResult = derivePurchasedCounts(ownedWithPurchased, installedCounts, installed !== null);

    if (purchasedCountsResult.status === "failed") {
      errors.push(purchasedCountsResult.issue);

      return createResult({
        status: "failed",
        observedAt,
        snapshot: null,
        capabilities,
        warnings,
        errors,
        explanation: "Augmentation observation failed because ownership observations are structurally inconsistent.",
      });
    }

    if (purchasedCountsResult.warning) {
      warnings.push(purchasedCountsResult.warning);
    }

    const purchasedCounts = purchasedCountsResult.counts;
    const factions = sortStrings(joinedFactions ?? []);
    const factionReputations = observeFactionReputations(this.repository, factions, warnings);
    const factionOffers = observeFactionOffers(this.repository, factions, warnings);
    const augmentationNames = collectAugmentationNames(installedCounts, purchasedCounts, factionOffers);
    const observations = augmentationNames.map((name) => {
      const detail = observeAugmentationDetail(this.repository, name, warnings);

      return createAugmentationObservation(
        name,
        factionOffers,
        installedCounts.get(name) ?? 0,
        purchasedCounts.get(name) ?? 0,
        detail
      );
    });
    const snapshot = createSnapshot({
      observedAt,
      capabilities,
      joinedFactions: factions,
      factionReputations,
      installedAugmentations: countsToOwnership(installedCounts),
      purchasedAugmentations: countsToOwnership(purchasedCounts),
      factionOffers,
      augmentations: observations,
      warnings,
    });
    const status = warnings.length > 0 ? "partial" : "complete";

    return createResult({
      status,
      observedAt,
      snapshot,
      capabilities,
      warnings,
      errors,
      explanation: status === "complete"
        ? `Observed ${observations.length} augmentation(s) completely.`
        : `Observed ${observations.length} augmentation(s) with partial data.`,
    });
  }
}

interface ResultInput {
  readonly status: AugmentationObservationResult["status"];
  readonly observedAt: number;
  readonly snapshot: AugmentationSnapshot | null;
  readonly capabilities: readonly AugmentationCapabilityObservation[];
  readonly warnings: readonly AugmentationObservationIssue[];
  readonly errors: readonly AugmentationObservationIssue[];
  readonly explanation: string;
}

interface SnapshotInput {
  readonly observedAt: number;
  readonly capabilities: readonly AugmentationCapabilityObservation[];
  readonly joinedFactions: readonly string[];
  readonly factionReputations: readonly AugmentationFactionReputationObservation[];
  readonly installedAugmentations: readonly AugmentationOwnershipCount[];
  readonly purchasedAugmentations: readonly AugmentationOwnershipCount[];
  readonly factionOffers: readonly AugmentationFactionOfferObservation[];
  readonly augmentations: readonly AugmentationObservation[];
  readonly warnings: readonly AugmentationObservationIssue[];
}

function observeFactionOffers(
  repository: AugmentationRepository,
  factions: readonly string[],
  warnings: AugmentationObservationIssue[]
): readonly AugmentationFactionOfferObservation[] {
  return Object.freeze(factions.map((faction) => {
    const augmentations = readArrayResult(
      repository.getAugmentationsFromFaction(faction),
      warnings
    );

    return Object.freeze({
      faction,
      augmentations: Object.freeze(sortStrings(augmentations ?? [])),
    });
  }));
}

function observeFactionReputations(
  repository: AugmentationRepository,
  factions: readonly string[],
  warnings: AugmentationObservationIssue[]
): readonly AugmentationFactionReputationObservation[] {
  return Object.freeze(factions.map((faction) => {
    const localWarnings: AugmentationObservationIssue[] = [];
    const reputation = readNumberResult(
      repository.getFactionReputation(faction),
      warnings,
      localWarnings,
      "faction-reputation",
      faction
    );

    return Object.freeze({
      faction,
      reputation,
      warnings: Object.freeze(sortIssues(localWarnings)),
    });
  }));
}

function observeAugmentationDetail(
  repository: AugmentationRepository,
  name: string,
  warnings: AugmentationObservationIssue[]
): AugmentationDetail {
  const localWarnings: AugmentationObservationIssue[] = [];
  const price = readNumberResult(
    repository.getAugmentationPrice(name),
    warnings,
    localWarnings,
    "augmentation-price",
    name
  );
  const reputationRequired = readNumberResult(
    repository.getAugmentationReputationRequirement(name),
    warnings,
    localWarnings,
    "augmentation-reputation",
    name
  );
  const prerequisites = readArrayResult(
    repository.getAugmentationPrerequisites(name),
    warnings,
    localWarnings,
  );

  return Object.freeze({
    price,
    reputationRequired,
    prerequisites: prerequisites ? Object.freeze(sortStrings(prerequisites)) : null,
    unavailableFacts: Object.freeze(localWarnings
      .map((warning) => warning.capability)
      .filter((capability): capability is AugmentationCapability => Boolean(capability))
      .filter((capability, index, values) => values.indexOf(capability) === index)
      .sort((a, b) => a.localeCompare(b))),
    warnings: Object.freeze(localWarnings),
  });
}

function createAugmentationObservation(
  name: string,
  factionOffers: readonly AugmentationFactionOfferObservation[],
  installedCount: number,
  purchasedCount: number,
  detail: AugmentationDetail
): AugmentationObservation {
  const isNeuroFlux = name === "NeuroFlux Governor";
  const totalObservedCount = installedCount + purchasedCount;

  return Object.freeze({
    name,
    offeredByFactions: Object.freeze(
      factionOffers
        .filter((offer) => offer.augmentations.includes(name))
        .map((offer) => offer.faction)
        .sort((a, b) => a.localeCompare(b))
    ),
    price: detail.price,
    reputationRequired: detail.reputationRequired,
    prerequisites: detail.prerequisites,
    installedCount,
    purchasedCount,
    repeatable: isNeuroFlux,
    observableLevel: isNeuroFlux ? totalObservedCount : null,
    unavailableFacts: detail.unavailableFacts,
    warnings: detail.warnings,
  });
}

function createSnapshot(input: SnapshotInput): AugmentationSnapshot {
  return Object.freeze({
    observedAt: input.observedAt,
    capabilities: Object.freeze([...input.capabilities]),
    joinedFactions: Object.freeze([...input.joinedFactions]),
    factionReputations: Object.freeze([...input.factionReputations]),
    installedAugmentations: Object.freeze([...input.installedAugmentations]),
    purchasedAugmentations: Object.freeze([...input.purchasedAugmentations]),
    factionOffers: Object.freeze([...input.factionOffers]),
    augmentations: Object.freeze([...input.augmentations].sort((a, b) => a.name.localeCompare(b.name))),
    warnings: Object.freeze(sortIssues(input.warnings)),
  });
}

function createResult(input: ResultInput): AugmentationObservationResult {
  return Object.freeze({
    status: input.status,
    observedAt: input.observedAt,
    snapshot: input.snapshot,
    capabilities: Object.freeze([...input.capabilities]),
    warnings: Object.freeze(sortIssues(input.warnings)),
    errors: Object.freeze(sortIssues(input.errors)),
    explanation: input.explanation,
  });
}

function readArrayResult<T>(
  result: AugmentationRepositoryReadResult<readonly T[]>,
  warnings: AugmentationObservationIssue[],
  localWarnings?: AugmentationObservationIssue[]
): readonly T[] | null {
  if (result.status === "available") {
    return Object.freeze([...result.value]);
  }

  warnings.push(result.issue);
  localWarnings?.push(result.issue);
  return null;
}

function readNumberResult(
  result: AugmentationRepositoryReadResult<number>,
  warnings: AugmentationObservationIssue[],
  localWarnings: AugmentationObservationIssue[],
  capability: AugmentationCapability,
  subject: string
): number | null {
  if (result.status !== "available") {
    warnings.push(result.issue);
    localWarnings.push(result.issue);
    return null;
  }

  if (!Number.isFinite(result.value)) {
    const warning = issue(
      "partial-data",
      capability,
      `Non-finite value observed for ${subject}.`,
      subject
    );
    warnings.push(warning);
    localWarnings.push(warning);
    return null;
  }

  return result.value;
}

function countNames(names: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();

  for (const name of names) {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }

  return counts;
}

type PurchasedCountsResult =
  | Readonly<{
      status: "available";
      counts: Map<string, number>;
      warning?: AugmentationObservationIssue;
    }>
  | Readonly<{
      status: "failed";
      counts: Map<string, number>;
      issue: AugmentationObservationIssue;
    }>;

function derivePurchasedCounts(
  ownedWithPurchased: readonly string[] | null,
  installed: Map<string, number>,
  installedAvailable: boolean
): PurchasedCountsResult {
  const purchased = new Map<string, number>();

  if (!installedAvailable || !ownedWithPurchased) {
    const missingCapabilities: AugmentationCapability[] = [];

    if (!installedAvailable) {
      missingCapabilities.push("installed-augmentations");
    }

    if (!ownedWithPurchased) {
      missingCapabilities.push("purchased-augmentations");
    }

    return {
      status: "available",
      counts: purchased,
      warning: issue(
        "partial-data",
        missingCapabilities[0] ?? "purchased-augmentations",
        `Purchased-but-not-installed augmentations could not be derived because ${missingCapabilities.join(" and ")} were unavailable.`
      ),
    };
  }

  const ownedCounts = countNames(ownedWithPurchased);

  for (const [name, installedCount] of installed) {
    const ownedCount = ownedCounts.get(name) ?? 0;

    if (ownedCount < installedCount) {
      return {
        status: "failed",
        counts: purchased,
        issue: issue(
          "unexpected-error",
          "purchased-augmentations",
          `Installed count for ${name} (${installedCount}) exceeds owned count including purchases (${ownedCount}).`,
          name
        ),
      };
    }
  }

  for (const [name, count] of ownedCounts) {
    const purchasedCount = count - (installed.get(name) ?? 0);

    if (purchasedCount > 0) {
      purchased.set(name, purchasedCount);
    }
  }

  return {
    status: "available",
    counts: purchased,
  };
}

function countsToOwnership(counts: Map<string, number>): readonly AugmentationOwnershipCount[] {
  return Object.freeze([...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, count]) => Object.freeze({ name, count })));
}

function collectAugmentationNames(
  installed: Map<string, number>,
  purchased: Map<string, number>,
  offers: readonly AugmentationFactionOfferObservation[]
): readonly string[] {
  const names = new Set<string>();

  for (const name of installed.keys()) {
    names.add(name);
  }

  for (const name of purchased.keys()) {
    names.add(name);
  }

  for (const offer of offers) {
    for (const name of offer.augmentations) {
      names.add(name);
    }
  }

  return Object.freeze([...names].sort((a, b) => a.localeCompare(b)));
}

function freezeCapabilities(
  capabilities: readonly AugmentationCapabilityObservation[]
): readonly AugmentationCapabilityObservation[] {
  return Object.freeze([...capabilities]
    .map((capability) => Object.freeze({ ...capability }))
    .sort((a, b) => a.capability.localeCompare(b.capability)));
}

function isUnavailable(
  capabilities: readonly AugmentationCapabilityObservation[],
  capabilityName: AugmentationCapability
): boolean {
  return capabilities.some(
    (capability) =>
      capability.capability === capabilityName &&
      capability.status === "unavailable"
  );
}

function issue(
  kind: AugmentationObservationIssueKind,
  capability: AugmentationCapability | undefined,
  message: string,
  subject?: string
): AugmentationObservationIssue {
  return Object.freeze({
    kind,
    capability,
    subject,
    message,
  });
}

function toIssue(
  error: unknown,
  fallbackKind: AugmentationObservationIssueKind,
  fallbackCapability?: AugmentationCapability,
  fallbackSubject?: string
): AugmentationObservationIssue {
  if (error instanceof AugmentationRepositoryReadError) {
    return issue(error.kind, error.capability, error.message, error.subject);
  }

  const message = error instanceof Error ? error.message : String(error);

  return issue(fallbackKind, fallbackCapability, message, fallbackSubject);
}

function sortStrings(values: readonly string[]): string[] {
  return [...values].sort((a, b) => a.localeCompare(b));
}

function sortIssues(values: readonly AugmentationObservationIssue[]): AugmentationObservationIssue[] {
  return [...values].sort((a, b) => issueSignature(a).localeCompare(issueSignature(b)));
}

function issueSignature(value: AugmentationObservationIssue): string {
  return [value.kind, value.capability ?? "", value.subject ?? "", value.message].join("|");
}
