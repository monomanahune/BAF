import type { NS } from "@ns";
import { Repository } from "../core/repository";
import { Augmentation } from "../augmentations/augmentation";
import { hasSingularityAccess } from "../common/singularity";
import type {
  AugmentationName,
  FactionName,
} from "../types/game-types";

export class AugmentationRepository extends Repository {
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
