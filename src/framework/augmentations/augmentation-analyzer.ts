import type { NS } from "@ns";
import type { FactionName } from "../types/game-types";
import type { AugmentationPlan, PlannedAugmentation } from "./augmentation-plan";
import { hasSingularityAccess } from "../common/singularity";

export interface FactionReputationGap {
  faction: FactionName;
  missingRep: number;
  requiredRep: number;
  currentRep: number;
  augmentations: string[];
}

export interface AugmentationAnalysis {
  totalCost: number;
  currentMoney: number;
  missingMoney: number;

  buyableNow: PlannedAugmentation[];
  blockedByMoney: PlannedAugmentation[];
  blockedByReputation: PlannedAugmentation[];

  reputationGaps: FactionReputationGap[];

  canBuyAll: boolean;
  recommendedFaction: FactionName | null;
  recommendation: string;
}

export function analyzeAugmentationPlan(
  ns: NS,
  plan: AugmentationPlan
): AugmentationAnalysis {
  const currentMoney = ns.getServerMoneyAvailable("home");

  const buyableNow: PlannedAugmentation[] = [];
  const blockedByMoney: PlannedAugmentation[] = [];
  const blockedByReputation: PlannedAugmentation[] = [];

  let runningCost = 0;

  for (const item of plan.items) {
    const factionRep = getFactionRep(ns, item.faction);
    const hasRep = factionRep >= item.augmentation.reputation;

    runningCost += item.effectivePrice;
    const hasMoney = currentMoney >= runningCost;

    if (hasRep && hasMoney) {
      buyableNow.push(item);
    } else {
      if (!hasRep) blockedByReputation.push(item);
      if (!hasMoney) blockedByMoney.push(item);
    }
  }

  const reputationGaps = buildReputationGaps(ns, blockedByReputation);
  const missingMoney = Math.max(0, plan.totalCost - currentMoney);
  const recommendedFaction = chooseRecommendedFaction(reputationGaps);

  return {
    totalCost: plan.totalCost,
    currentMoney,
    missingMoney,

    buyableNow,
    blockedByMoney,
    blockedByReputation,

    reputationGaps,

    canBuyAll: missingMoney <= 0 && reputationGaps.length === 0,
    recommendedFaction,

    recommendation: buildRecommendation(
      missingMoney,
      reputationGaps,
      recommendedFaction
    ),
  };
}

function buildReputationGaps(
  ns: NS,
  blocked: PlannedAugmentation[]
): FactionReputationGap[] {
  const map = new Map<FactionName, FactionReputationGap>();

  for (const item of blocked) {
    const faction = item.faction;
    const currentRep = getFactionRep(ns, faction);
    const requiredRep = item.augmentation.reputation;
    const missingRep = Math.max(0, requiredRep - currentRep);

    const existing = map.get(faction);

    if (!existing) {
      map.set(faction, {
        faction,
        currentRep,
        requiredRep,
        missingRep,
        augmentations: [item.augmentation.name],
      });
      continue;
    }

    existing.requiredRep = Math.max(existing.requiredRep, requiredRep);
    existing.missingRep = Math.max(0, existing.requiredRep - existing.currentRep);
    existing.augmentations.push(item.augmentation.name);
  }

  return [...map.values()].sort((a, b) => a.missingRep - b.missingRep);
}

function getFactionRep(ns: NS, faction: FactionName): number {
  if (!hasSingularityAccess(ns)) return 0;
  return ns.singularity.getFactionRep(faction);
}

function chooseRecommendedFaction(
  gaps: FactionReputationGap[]
): FactionName | null {
  if (gaps.length === 0) return null;
  return gaps[0].faction;
}

function buildRecommendation(
  missingMoney: number,
  gaps: FactionReputationGap[],
  recommendedFaction: FactionName | null
): string {
  if (missingMoney <= 0 && gaps.length === 0) {
    return "All planned augmentations are buyable. Consider buying and installing.";
  }

  if (gaps.length > 0 && recommendedFaction) {
    return `Farm reputation for ${recommendedFaction}.`;
  }

  return "Farm money.";
}
