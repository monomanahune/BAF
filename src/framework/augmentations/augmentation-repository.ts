import type { NS } from "@ns";
import { Repository } from "../core/repository";
import { Augmentation } from "../augmentations/augmentation";
import { hasSingularityAccess } from "../common/singularity";
import {
  AugmentationRepositoryReadError,
  type AugmentationCapability,
  type AugmentationCapabilityObservation,
  type AugmentationRepository as AugmentationObservationRepository,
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
    const singularityAvailable = hasAugmentationObservationAccess(this.ns);
    const status = singularityAvailable ? "available" : "unavailable";
    const explanation = singularityAvailable
      ? "Singularity augmentation observation APIs are available."
      : "Singularity augmentation observation APIs are unavailable.";

    return Object.freeze([
      capability("singularity", status, explanation),
      capability("installed-augmentations", status, explanation),
      capability("purchased-augmentations", status, explanation),
      capability("joined-factions", "available", "Joined factions are available from getPlayer()."),
      capability("faction-offers", status, explanation),
      capability("augmentation-price", status, explanation),
      capability("augmentation-reputation", status, explanation),
      capability("augmentation-prerequisites", status, explanation),
    ]);
  }

  public getInstalledAugmentations(): readonly string[] {
    this.ensureObservationAccess("installed-augmentations");
    return [...this.ns.singularity.getOwnedAugmentations(false)];
  }

  public getOwnedAugmentationsIncludingPurchased(): readonly string[] {
    this.ensureObservationAccess("purchased-augmentations");
    return [...this.ns.singularity.getOwnedAugmentations(true)];
  }

  public getJoinedFactions(): readonly string[] {
    return [...this.ns.getPlayer().factions].map((faction) => String(faction));
  }

  public getAugmentationsFromFaction(faction: string): readonly string[] {
    this.ensureObservationAccess("faction-offers", faction);
    return [...this.ns.singularity.getAugmentationsFromFaction(faction as FactionName)];
  }

  public getAugmentationPrice(name: string): number {
    this.ensureObservationAccess("augmentation-price", name);
    return this.ns.singularity.getAugmentationPrice(name);
  }

  public getAugmentationReputationRequirement(name: string): number {
    this.ensureObservationAccess("augmentation-reputation", name);
    return this.ns.singularity.getAugmentationRepReq(name);
  }

  public getAugmentationPrerequisites(name: string): readonly string[] {
    this.ensureObservationAccess("augmentation-prerequisites", name);
    return [...this.ns.singularity.getAugmentationPrereq(name)];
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

  private ensureObservationAccess(capabilityName: AugmentationCapability, subject?: string): void {
    if (hasAugmentationObservationAccess(this.ns)) {
      return;
    }

    throw new AugmentationRepositoryReadError(
      "capability-unavailable",
      capabilityName,
      `Singularity capability ${capabilityName} is unavailable.`,
      subject
    );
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

function hasAugmentationObservationAccess(ns: NS): boolean {
  const singularity = (ns as any).singularity;

  return Boolean(
    singularity &&
      typeof singularity.getOwnedAugmentations === "function" &&
      typeof singularity.getAugmentationsFromFaction === "function" &&
      typeof singularity.getAugmentationPrice === "function" &&
      typeof singularity.getAugmentationRepReq === "function" &&
      typeof singularity.getAugmentationPrereq === "function"
  );
}
