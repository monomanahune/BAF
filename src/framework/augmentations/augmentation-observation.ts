export type AugmentationObservationStatus =
  | "complete"
  | "partial"
  | "unavailable"
  | "failed";

export type AugmentationCapability =
  | "singularity"
  | "installed-augmentations"
  | "purchased-augmentations"
  | "joined-factions"
  | "faction-offers"
  | "faction-reputation"
  | "augmentation-price"
  | "augmentation-reputation"
  | "augmentation-prerequisites";

export type AugmentationCapabilityStatus =
  | "available"
  | "unavailable"
  | "failed";

export interface AugmentationCapabilityObservation {
  readonly capability: AugmentationCapability;
  readonly status: AugmentationCapabilityStatus;
  readonly explanation: string;
}

export type AugmentationObservationIssueKind =
  | "capability-unavailable"
  | "partial-data"
  | "unexpected-error";

export interface AugmentationObservationIssue {
  readonly kind: AugmentationObservationIssueKind;
  readonly capability?: AugmentationCapability;
  readonly subject?: string;
  readonly message: string;
}

export type AugmentationRepositoryReadStatus =
  | "available"
  | "unavailable"
  | "failed";

export type AugmentationRepositoryReadResult<T> =
  | Readonly<{
      status: "available";
      value: T;
    }>
  | Readonly<{
      status: "unavailable";
      issue: AugmentationObservationIssue;
    }>
  | Readonly<{
      status: "failed";
      issue: AugmentationObservationIssue;
    }>;

export interface AugmentationFactionOfferObservation {
  readonly faction: string;
  readonly augmentations: readonly string[];
}

export interface AugmentationFactionReputationObservation {
  readonly faction: string;
  readonly reputation: number | null;
  readonly warnings: readonly AugmentationObservationIssue[];
}

export interface AugmentationObservation {
  readonly name: string;
  readonly offeredByFactions: readonly string[];
  readonly price: number | null;
  readonly reputationRequired: number | null;
  readonly prerequisites: readonly string[] | null;
  readonly installedCount: number;
  readonly purchasedCount: number;
  readonly repeatable: boolean | null;
  readonly observableLevel: number | null;
  readonly unavailableFacts: readonly AugmentationCapability[];
  readonly warnings: readonly AugmentationObservationIssue[];
}

export interface AugmentationSnapshot {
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

export interface AugmentationOwnershipCount {
  readonly name: string;
  readonly count: number;
}

export interface AugmentationObservationResult {
  readonly status: AugmentationObservationStatus;
  readonly observedAt: number;
  readonly snapshot: AugmentationSnapshot | null;
  readonly capabilities: readonly AugmentationCapabilityObservation[];
  readonly warnings: readonly AugmentationObservationIssue[];
  readonly errors: readonly AugmentationObservationIssue[];
  readonly explanation: string;
}

export interface AugmentationRepository {
  getCapabilities(): readonly AugmentationCapabilityObservation[];
  getInstalledAugmentations(): AugmentationRepositoryReadResult<readonly string[]>;
  getOwnedAugmentationsIncludingPurchased(): AugmentationRepositoryReadResult<readonly string[]>;
  getJoinedFactions(): AugmentationRepositoryReadResult<readonly string[]>;
  getFactionReputation(faction: string): AugmentationRepositoryReadResult<number>;
  getAugmentationsFromFaction(faction: string): AugmentationRepositoryReadResult<readonly string[]>;
  getAugmentationPrice(name: string): AugmentationRepositoryReadResult<number>;
  getAugmentationReputationRequirement(name: string): AugmentationRepositoryReadResult<number>;
  getAugmentationPrerequisites(name: string): AugmentationRepositoryReadResult<readonly string[]>;
}

export class AugmentationRepositoryReadError extends Error {
  constructor(
    readonly kind: AugmentationObservationIssueKind,
    readonly capability: AugmentationCapability,
    message: string,
    readonly subject?: string
  ) {
    super(message);
    this.name = "AugmentationRepositoryReadError";
  }
}
