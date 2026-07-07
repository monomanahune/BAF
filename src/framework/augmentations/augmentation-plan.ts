import type { FactionName, AugmentationName } from "../types/game-types";
import type { Augmentation } from "./augmentation";

export interface PlannedAugmentation {
  augmentation: Augmentation;
  faction: FactionName;
  order: number;
  priceMultiplier: number;
  effectivePrice: number;
}

export interface AugmentationPlan {
  items: PlannedAugmentation[];
  totalCost: number;
  missingMoney: number;
}