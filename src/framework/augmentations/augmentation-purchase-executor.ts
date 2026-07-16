import type { FactionName, NS } from "@ns";
import type {
  AugmentationProjectedPurchase,
  AugmentationPurchasePlan,
} from "./augmentation-purchase-planning";

export interface AugmentationPurchaseExecutionOptions {
  readonly maximumPlanAgeMs: number;
  readonly abortOnFailure: boolean;
  readonly dryRun: boolean;
  readonly now?: number;
}

export interface AugmentationPurchaseActionResult {
  readonly sequenceIndex: number;
  readonly augmentationName: string;
  readonly faction: string;
  readonly status: "completed" | "skipped" | "failed" | "dry-run";
  readonly actualPrice: number | null;
  readonly explanation: string;
}

export interface AugmentationPurchaseExecutionResult {
  readonly planId: string;
  readonly status: "completed" | "partially-completed" | "failed" | "dry-run" | "stale" | "invalid";
  readonly actions: readonly AugmentationPurchaseActionResult[];
  readonly actualSpend: number;
  readonly remainingMoney: number;
  readonly explanation: string;
}

export function executeAugmentationPurchasePlan(
  ns: NS,
  plan: AugmentationPurchasePlan,
  options: AugmentationPurchaseExecutionOptions
): AugmentationPurchaseExecutionResult {
  const now = options.now ?? Date.now();
  if (!plan.planId || !plan.complete || plan.purchases.some((purchase, index) => purchase.sequenceIndex !== index)) {
    return result(plan.planId, "invalid", [], 0, ns.getServerMoneyAvailable("home"), "Plan identity, completeness or sequence is invalid.");
  }
  if (now - plan.snapshotObservedAt > options.maximumPlanAgeMs) {
    return result(plan.planId, "stale", [], 0, ns.getServerMoneyAvailable("home"), "Plan snapshot is stale.");
  }

  const actions: AugmentationPurchaseActionResult[] = [];
  let actualSpend = 0;

  for (const purchase of plan.purchases) {
    const validation = validatePurchase(ns, plan, purchase);
    if (validation) {
      actions.push(action(purchase, "failed", null, validation));
      if (options.abortOnFailure) break;
      continue;
    }

    const actualPrice = ns.singularity.getAugmentationPrice(purchase.augmentationName);
    if (options.dryRun) {
      actions.push(action(purchase, "dry-run", actualPrice, "Dry-run: purchase validated but not executed."));
      continue;
    }

    const beforeMoney = ns.getServerMoneyAvailable("home");
    const success = ns.singularity.purchaseAugmentation(
      purchase.selectedFaction as FactionName,
      purchase.augmentationName
    );
    if (!success) {
      actions.push(action(purchase, "failed", actualPrice, "purchaseAugmentation returned false."));
      if (options.abortOnFailure) break;
      continue;
    }
    const afterMoney = ns.getServerMoneyAvailable("home");
    actualSpend += Math.max(0, beforeMoney - afterMoney);
    actions.push(action(purchase, "completed", actualPrice, "Exact planned augmentation purchased."));
  }

  const failures = actions.filter((entry) => entry.status === "failed").length;
  const completed = actions.filter((entry) => entry.status === "completed").length;
  const status = options.dryRun
    ? "dry-run"
    : failures === 0 && completed === plan.purchases.length
      ? "completed"
      : completed > 0
        ? "partially-completed"
        : "failed";
  return result(
    plan.planId,
    status,
    actions,
    actualSpend,
    ns.getServerMoneyAvailable("home"),
    `Augmentation purchase execution ${status}: ${completed}/${plan.purchases.length} completed.`
  );
}

function validatePurchase(
  ns: NS,
  plan: AugmentationPurchasePlan,
  purchase: AugmentationProjectedPurchase
): string | null {
  const player = ns.getPlayer();
  if (!player.factions.includes(purchase.selectedFaction as FactionName)) {
    return `Faction ${purchase.selectedFaction} is no longer joined.`;
  }
  const reputation = ns.singularity.getFactionRep(purchase.selectedFaction as FactionName);
  if (reputation < purchase.reputationRequired) {
    return `Faction reputation ${reputation} is below ${purchase.reputationRequired}.`;
  }
  const price = ns.singularity.getAugmentationPrice(purchase.augmentationName);
  const money = ns.getServerMoneyAvailable("home");
  if (price > money - plan.financialReserve) {
    return `Current price ${price} would violate reserve ${plan.financialReserve}.`;
  }
  return null;
}

function action(
  purchase: AugmentationProjectedPurchase,
  status: AugmentationPurchaseActionResult["status"],
  actualPrice: number | null,
  explanation: string
): AugmentationPurchaseActionResult {
  return Object.freeze({
    sequenceIndex: purchase.sequenceIndex,
    augmentationName: purchase.augmentationName,
    faction: purchase.selectedFaction,
    status,
    actualPrice,
    explanation,
  });
}

function result(
  planId: string,
  status: AugmentationPurchaseExecutionResult["status"],
  actions: readonly AugmentationPurchaseActionResult[],
  actualSpend: number,
  remainingMoney: number,
  explanation: string
): AugmentationPurchaseExecutionResult {
  return Object.freeze({
    planId,
    status,
    actions: Object.freeze([...actions]),
    actualSpend,
    remainingMoney,
    explanation,
  });
}
