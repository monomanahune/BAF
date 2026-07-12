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
  | "augmentation-price"
  | "augmentation-reputation"
  | "augmentation-prerequisites";

export type AugmentationCapabilityStatus =
  | "available"
  | "unavailable"
  | "error";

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

export interface AugmentationFactionOfferObservation {
  readonly faction: string;
  readonly augmentations: readonly string[];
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
  getInstalledAugmentations(): readonly string[];
  getOwnedAugmentationsIncludingPurchased(): readonly string[];
  getJoinedFactions(): readonly string[];
  getAugmentationsFromFaction(faction: string): readonly string[];
  getAugmentationPrice(name: string): number;
  getAugmentationReputationRequirement(name: string): number;
  getAugmentationPrerequisites(name: string): readonly string[];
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
