// src/framework/tests/test-augmentation-analyzer.ts
import type { NS } from "@ns";
import { GameContext } from "../context/game-context";
import { Augmentation } from "../augmentations/augmentation";
import type { AugmentationPlan } from "../augmentations/augmentation-plan";
import { buildAugmentationPlan } from "../augmentations/augmentation-planner";
import { analyzeAugmentationPlan } from "../augmentations/augmentation-analyzer";

export async function main(ns: NS): Promise<void> {
  runReputationGapRegressionTest();

  const ctx = new GameContext(ns);

  const plan = buildAugmentationPlan(ns, ctx.augmentations.getAvailable());
  const analysis = analyzeAugmentationPlan(ns, plan);

  ns.tprint(`Buyable now: ${analysis.buyableNow.length}`);
  ns.tprint(`Missing money: ${ns.format.number(analysis.missingMoney)}`);
  ns.tprint(`Recommended faction: ${analysis.recommendedFaction ?? "none"}`);
  ns.tprint(`Recommendation: ${analysis.recommendation}`);

  for (const gap of analysis.reputationGaps.slice(0, 5)) {
    ns.tprint(
      `${gap.faction}: missingRep=${ns.format.number(gap.missingRep)} for ${gap.augmentations.length} aug(s)`
    );
  }
}

function runReputationGapRegressionTest(): void {
  const fakeNs = {
    getServerMoneyAvailable: () => 1_500,
    singularity: {
      checkFactionInvitations: () => [],
      joinFaction: () => true,
      workForFaction: () => true,
      getOwnedAugmentations: () => [],
      getAugmentationsFromFaction: () => [],
      getFactionRep: (faction: string) => {
        if (faction === "CyberSec") return 100;
        if (faction === "NiteSec") return 1_000;
        return 0;
      },
    },
  } as unknown as NS;

  const plan: AugmentationPlan = {
    items: [
      {
        augmentation: new Augmentation(
          "Needs Reputation",
          ["CyberSec"],
          500,
          1_000,
          []
        ),
        faction: "CyberSec",
        order: 1,
        priceMultiplier: 1,
        effectivePrice: 500,
      },
      {
        augmentation: new Augmentation(
          "Needs Money",
          ["NiteSec"],
          2_000,
          100,
          []
        ),
        faction: "NiteSec",
        order: 2,
        priceMultiplier: 1,
        effectivePrice: 2_000,
      },
    ],
    totalCost: 2_500,
    missingMoney: 1_000,
  };

  const analysis = analyzeAugmentationPlan(fakeNs, plan);

  if (analysis.blockedByReputation.length !== 1) {
    throw new Error("Expected one augmentation blocked by reputation.");
  }

  if (analysis.blockedByMoney.length !== 1) {
    throw new Error("Expected one augmentation blocked by money.");
  }

  if (analysis.reputationGaps.length !== 1) {
    throw new Error("Expected reputation gaps to include reputation-blocked items only.");
  }

  const [gap] = analysis.reputationGaps;

  if (gap.faction !== "CyberSec") {
    throw new Error(`Expected CyberSec reputation gap, got ${gap.faction}.`);
  }

  if (gap.augmentations.includes("Needs Money")) {
    throw new Error("Money-only blocked augmentation leaked into reputation gaps.");
  }
}
