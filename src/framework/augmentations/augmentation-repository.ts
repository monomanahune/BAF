import type { NS } from "@ns";
import { Repository } from "../core/repository";
import { Augmentation } from "../augmentations/augmentation";
import { hasSingularityAccess } from "../common/singularity";
import {
  type AugmentationCapability,
  type AugmentationCapabilityObservation,
  type AugmentationCapabilityStatus,
  type AugmentationObservationIssueKind,
  type AugmentationObservationIssue,
  type AugmentationRepository as AugmentationObservationRepository,
  type AugmentationRepositoryReadResult,
} from "./augmentation-observation";
import type {
  AugmentationName,
  FactionName,
} from "../types/game-types";

export class AugmentationRepository extends Repository implements AugmentationObservationRepository {
  private static repository: AugmentationRepository | null = null;

  private augmentations = new Map<AugmentationName, Augmentation>();
  private owned = new Set<AugmentationName>();
  private installed = new Set<AugmentationName>();

  public static instance(ns: NS): AugmentationRepository {
    return new AugmentationRepository(ns);
  }

  public getAll(): Augmentation[] {
    this.ensureFresh();
    return [...this.augmentations.values()];
  }

  public get(name: AugmentationName): Augmentation | null {
    this.ensureFresh();
    return this.augmentations.get(name) ?? null;
  }

  public getOwned(): Set<AugmentationName> {
    this.ensureFresh();
    return new Set(this.owned);
  }

  public getInstalled(): Set<AugmentationName> {
    this.ensureFresh();
    return new Set(this.installed);
  }

  public getAvailable(): Augmentation[] {
    this.ensureFresh();

    return this.getAll().filter((aug) => !this.owned.has(aug.name));
  }

  public getCapabilities(): readonly AugmentationCapabilityObservation[] {
    const singularity = getSingularityNamespace(this.ns);
    const singularityAvailable = Boolean(singularity);
    const ownedStatus = hasFunction(singularity, "getOwnedAugmentations") ? "available" : "unavailable";
    const offerStatus = hasFunction(singularity, "getAugmentationsFromFaction") ? "available" : "unavailable";
    const factionReputationStatus = hasFunction(singularity, "getFactionRep") ? "available" : "unavailable";
    const priceStatus = hasFunction(singularity, "getAugmentationPrice") ? "available" : "unavailable";
    const reputationStatus = hasFunction(singularity, "getAugmentationRepReq") ? "available" : "unavailable";
    const prerequisiteStatus = hasFunction(singularity, "getAugmentationPrereq") ? "available" : "unavailable";

    return Object.freeze([
      capability(
        "singularity",
        singularityAvailable ? "available" : "unavailable",
        singularityAvailable
          ? "Singularity namespace is available."
          : "Singularity namespace is unavailable."
      ),
      capability("installed-augmentations", ownedStatus, capabilityExplanation("getOwnedAugmentations", ownedStatus)),
      capability("purchased-augmentations", ownedStatus, capabilityExplanation("getOwnedAugmentations", ownedStatus)),
      capability("joined-factions", "available", "Joined factions are available from getPlayer()."),
      capability("faction-offers", offerStatus, capabilityExplanation("getAugmentationsFromFaction", offerStatus)),
      capability("faction-reputation", factionReputationStatus, capabilityExplanation("getFactionRep", factionReputationStatus)),
      capability("augmentation-price", priceStatus, capabilityExplanation("getAugmentationPrice", priceStatus)),
      capability("augmentation-reputation", reputationStatus, capabilityExplanation("getAugmentationRepReq", reputationStatus)),
      capability("augmentation-prerequisites", prerequisiteStatus, capabilityExplanation("getAugmentationPrereq", prerequisiteStatus)),
    ]);
  }

  public getInstalledAugmentations(): AugmentationRepositoryReadResult<readonly string[]> {
    return readObservation(
      this.ns,
      "installed-augmentations",
      undefined,
      () => [...this.ns.singularity.getOwnedAugmentations(false)]
    );
  }

  public getOwnedAugmentationsIncludingPurchased(): AugmentationRepositoryReadResult<readonly string[]> {
    return readObservation(
      this.ns,
      "purchased-augmentations",
      undefined,
      () => [...this.ns.singularity.getOwnedAugmentations(true)]
    );
  }

  public getJoinedFactions(): AugmentationRepositoryReadResult<readonly string[]> {
    return readAvailable(() => [...this.ns.getPlayer().factions].map((faction) => String(faction)), "joined-factions");
  }

  public getFactionReputation(faction: string): AugmentationRepositoryReadResult<number> {
    return readObservation(
      this.ns,
      "faction-reputation",
      faction,
      () => this.ns.singularity.getFactionRep(faction as FactionName)
    );
  }

  public getAugmentationsFromFaction(faction: string): AugmentationRepositoryReadResult<readonly string[]> {
    return readObservation(
      this.ns,
      "faction-offers",
      faction,
      () => [...this.ns.singularity.getAugmentationsFromFaction(faction as FactionName)]
    );
  }

  public getAugmentationPrice(name: string): AugmentationRepositoryReadResult<number> {
    return readObservation(
      this.ns,
      "augmentation-price",
      name,
      () => this.ns.singularity.getAugmentationPrice(name)
    );
  }

  public getAugmentationReputationRequirement(name: string): AugmentationRepositoryReadResult<number> {
    return readObservation(
      this.ns,
      "augmentation-reputation",
      name,
      () => this.ns.singularity.getAugmentationRepReq(name)
    );
  }

  public getAugmentationPrerequisites(name: string): AugmentationRepositoryReadResult<readonly string[]> {
    return readObservation(
      this.ns,
      "augmentation-prerequisites",
      name,
      () => [...this.ns.singularity.getAugmentationPrereq(name)]
    );
  }

  protected refresh(): void {
    this.augmentations.clear();

    if (!hasSingularityAccess(this.ns)) {
      this.owned.clear();
      this.installed.clear();
      return;
    }

    this.owned = new Set(
      this.ns.singularity.getOwnedAugmentations(true)
    );

    this.installed = new Set(
      this.ns.singularity.getOwnedAugmentations(false)
    );

    const factions = this.ns.getPlayer().factions as FactionName[];

    for (const faction of factions) {
      const names = this.ns.singularity.getAugmentationsFromFaction(faction);

      for (const name of names) {
        if (name === "NeuroFlux Governor") continue;

        const existing = this.augmentations.get(name);

        if (existing) {
          existing.factions.push(faction);
          continue;
        }

        this.augmentations.set(
          name,
          new Augmentation(
            name,
            [faction],
            this.ns.singularity.getAugmentationPrice(name),
            this.ns.singularity.getAugmentationRepReq(name),
            this.ns.singularity.getAugmentationPrereq(name)
          )
        );
      }
    }
  }
}

function capability(
  capabilityName: AugmentationCapability,
  status: AugmentationCapabilityObservation["status"],
  explanation: string
): AugmentationCapabilityObservation {
  return Object.freeze({
    capability: capabilityName,
    status,
    explanation,
  });
}

function readObservation<T>(
  ns: NS,
  capabilityName: AugmentationCapability,
  subject: string | undefined,
  read: () => T
): AugmentationRepositoryReadResult<T> {
  if (!isCapabilityAvailable(ns, capabilityName)) {
    return {
      status: "unavailable",
      issue: issue(
        "capability-unavailable",
        capabilityName,
        `Singularity capability ${capabilityName} is unavailable.`,
        subject
      ),
    };
  }

  return readAvailable(read, capabilityName, subject);
}

function readAvailable<T>(
  read: () => T,
  capabilityName: AugmentationCapability,
  subject?: string
): AugmentationRepositoryReadResult<T> {
  try {
    return Object.freeze({
      status: "available" as const,
      value: read(),
    });
  } catch (error) {
    return Object.freeze({
      status: "failed" as const,
      issue: issue(
        "unexpected-error",
        capabilityName,
        error instanceof Error ? error.message : String(error),
        subject
      ),
    });
  }
}

function issue(
  kind: AugmentationObservationIssueKind,
  capabilityName: AugmentationCapability,
  message: string,
  subject?: string
): AugmentationObservationIssue {
  return Object.freeze({
    kind,
    capability: capabilityName,
    subject,
    message,
  });
}

function isCapabilityAvailable(ns: NS, capabilityName: AugmentationCapability): boolean {
  const singularity = getSingularityNamespace(ns);

  switch (capabilityName) {
    case "singularity":
      return Boolean(singularity);
    case "installed-augmentations":
    case "purchased-augmentations":
      return hasFunction(singularity, "getOwnedAugmentations");
    case "faction-offers":
      return hasFunction(singularity, "getAugmentationsFromFaction");
    case "faction-reputation":
      return hasFunction(singularity, "getFactionRep");
    case "augmentation-price":
      return hasFunction(singularity, "getAugmentationPrice");
    case "augmentation-reputation":
      return hasFunction(singularity, "getAugmentationRepReq");
    case "augmentation-prerequisites":
      return hasFunction(singularity, "getAugmentationPrereq");
    case "joined-factions":
      return typeof ns.getPlayer === "function";
  }
}

function hasFunction(target: unknown, name: string): boolean {
  return Boolean(target && typeof (target as Record<string, unknown>)[name] === "function");
}

function capabilityExplanation(apiName: string, status: AugmentationCapabilityStatus): string {
  return status === "available"
    ? `${apiName} is available.`
    : `${apiName} is unavailable.`;
}

function getSingularityNamespace(ns: NS): unknown {
  return (ns as unknown as { readonly singularity?: unknown }).singularity;
}

function hasAugmentationObservationAccess(ns: NS): boolean {
  const singularity = getSingularityNamespace(ns);

  if (!singularity || typeof singularity !== "object") {
    return false;
  }

  const api = singularity as Record<string, unknown>;

  return Boolean(
    typeof api.getOwnedAugmentations === "function" &&
      typeof api.getAugmentationsFromFaction === "function" &&
      typeof api.getFactionRep === "function" &&
      typeof api.getAugmentationPrice === "function" &&
      typeof api.getAugmentationRepReq === "function" &&
      typeof api.getAugmentationPrereq === "function"
  );
}
