import type { NS } from "@ns";
import type { FactionName, AugmentationName } from "../types/game-types";
import type { Augmentation } from "./augmentation";
import type { AugmentationPlan, PlannedAugmentation } from "./augmentation-plan";
import { hasSingularityAccess } from "../common/singularity";

const PRICE_MULTIPLIER = 1.9;

export function buildAugmentationPlan(
  ns: NS,
  augmentations: Augmentation[]
): AugmentationPlan {
  const byName = new Map<AugmentationName, Augmentation>(
    augmentations.map((a) => [a.name, a])
  );

  const planned = new Set<AugmentationName>();
  const items: PlannedAugmentation[] = [];

  while (planned.size < augmentations.length) {
    const available = augmentations.filter((aug) => {
      if (planned.has(aug.name)) return false;

      return aug.prerequisites.every(
        (p) => !byName.has(p) || planned.has(p)
      );
    });

    if (available.length === 0) {
      break;
    }

    available.sort((a, b) => b.price - a.price);

    const chosen = available[0];
    const order = items.length;
    const priceMultiplier = Math.pow(PRICE_MULTIPLIER, order);
    const effectivePrice = chosen.price * priceMultiplier;

    items.push({
      augmentation: chosen,
      faction: chooseBestFaction(ns, chosen),
      order: order + 1,
      priceMultiplier,
      effectivePrice,
    });

    planned.add(chosen.name);
  }

  const totalCost = items.reduce((sum, item) => sum + item.effectivePrice, 0);
  const money = ns.getServerMoneyAvailable("home");

  return {
    items,
    totalCost,
    missingMoney: Math.max(0, totalCost - money),
  };
}

function chooseBestFaction(ns: NS, aug: Augmentation): FactionName {
  if (!hasSingularityAccess(ns)) return aug.factions[0];

  return [...aug.factions].sort(
    (a, b) => ns.singularity.getFactionRep(b) - ns.singularity.getFactionRep(a)
  )[0];
}
