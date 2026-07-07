// src/framework/tests/test-augmentation-analyzer.ts
import type { NS } from "@ns";
import { GameContext } from "../context/game-context";
import { buildAugmentationPlan } from "../augmentations/augmentation-planner";
import { analyzeAugmentationPlan } from "../augmentations/augmentation-analyzer";

export async function main(ns: NS): Promise<void> {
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