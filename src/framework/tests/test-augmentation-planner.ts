import type { NS } from "@ns";
import { buildAugmentationPlan } from "../augmentations/augmentation-planner";
import { GameContext } from "../context/game-context";

export async function main(ns: NS): Promise<void> {
  
  const ctx = new GameContext(ns);
  const repo = ctx.augmentations;

  const plan = buildAugmentationPlan(ns, repo.getAvailable());

  ns.tprint("=== AUGMENTATION PLAN ===");

  for (const item of plan.items.slice(0, 20)) {
    ns.tprint(
      `${String(item.order).padStart(2, "0")}. ${item.augmentation.name} | ` +
        `${item.faction} | base=${ns.format.number(item.augmentation.price)} | ` +
        `x${item.priceMultiplier.toFixed(2)} | ` +
        `pay=${ns.format.number(item.effectivePrice)}`
    );
  }

  ns.tprint(`Total: ${ns.format.number(plan.totalCost)}`);
  ns.tprint(`Missing money: ${ns.format.number(plan.missingMoney)}`);
}