import type { NS } from "@ns";
import { AugmentationObserver } from "../augmentations/augmentation-observer";
import { AugmentationStrategicOpportunityEvaluator } from "../augmentations/augmentation-opportunity-evaluator";
import type {
  AugmentationPlanningIssue,
  AugmentationPurchaseTarget,
} from "../augmentations/augmentation-purchase-planning";
import {
  BITBURNER_3_0_1_PRICING_DEFAULTS,
  getBitburner301StandardPurchaseMultiplier,
} from "../augmentations/augmentation-pricing-model";
import { AugmentationRepository } from "../augmentations/augmentation-repository";
import { createAugmentationTargetPortfolio } from "../augmentations/augmentation-target-portfolio";
import type {
  StrategicClass,
  StrategicGoal,
  StrategicObjective,
} from "../strategy/strategic-decision";

const STRATEGIC_CLASSES: readonly StrategicClass[] = Object.freeze([
  "required",
  "progression",
  "investment",
  "optimization",
  "optional",
]);

export async function main(ns: NS): Promise<void> {
  const targets = parseTargets(ns.args[0]);
  const goal = parseRequiredString(ns.args[1]);
  const objective = parseRequiredString(ns.args[2]);
  const strategicClass = parseStrategicClass(ns.args[3]);

  if (!targets || !goal || !objective || !strategicClass) {
    ns.tprint("[AUG][STRATEGIC][INVALID-ARGUMENT] Targets, goal, objective and strategic class are required.");
    printUsage(ns);
    return;
  }

  const reserve = parseNonNegativeNumber(ns.args[4]) ?? 0;
  const availableMoney = parseNonNegativeNumber(ns.args[5])
    ?? ns.getServerMoneyAvailable("home");
  const sourceFile11Level = ns.getResetInfo().ownedSF.get(11) ?? 0;
  const standardPurchaseMultiplier = parsePositiveNumber(ns.args[6])
    ?? getBitburner301StandardPurchaseMultiplier(sourceFile11Level);
  const portfolioId = parseRequiredString(ns.args[7]) ?? "manual-augmentation-portfolio";
  const requiredJustification = parseRequiredString(ns.args[8]) ?? undefined;
  const observation = new AugmentationObserver(new AugmentationRepository(ns)).observe();
  const portfolio = createAugmentationTargetPortfolio({
    id: portfolioId,
    title: `Explicit augmentation portfolio ${portfolioId}`,
    purpose: "Evaluate the explicitly supplied augmentation targets without executing them.",
    targets,
    supportedGoals: [goal as StrategicGoal],
    alignedObjectives: [objective as StrategicObjective],
    strategicClass,
    explanation: "This portfolio was supplied directly through the diagnostic tool arguments.",
    requiredJustification,
  });
  const context = Object.freeze({
    availableMoney,
    financialReserve: reserve,
    horizonSeconds: 0,
    strategicGoal: goal as StrategicGoal,
    activeObjective: objective as StrategicObjective,
  });
  const pricing = Object.freeze({
    ...BITBURNER_3_0_1_PRICING_DEFAULTS,
    standardPurchaseMultiplier,
  });

  ns.tprint(`[AUG][STRATEGIC] observationStatus=${observation.status} observedAt=${observation.observedAt}`);
  if (!observation.snapshot) {
    ns.tprint(`[AUG][STRATEGIC] ${observation.explanation}`);
    for (const error of observation.errors) {
      ns.tprint(`[AUG][STRATEGIC][OBSERVATION-ERROR] ${error.message}`);
    }
    return;
  }

  const evaluation = new AugmentationStrategicOpportunityEvaluator({
    snapshot: observation.snapshot,
    portfolio,
    pricing,
  }).evaluate(context);

  ns.tprint(`[AUG][STRATEGIC][PORTFOLIO] id=${portfolio.id} title=${portfolio.title}`);
  ns.tprint(`[AUG][STRATEGIC][PORTFOLIO] purpose=${portfolio.purpose}`);
  ns.tprint(`[AUG][STRATEGIC][PORTFOLIO] targets=${formatTargets(portfolio.targets)}`);
  ns.tprint(`[AUG][STRATEGIC][CONTEXT] goal=${goal} objective=${objective} class=${portfolio.strategicClass}`);
  ns.tprint(`[AUG][STRATEGIC][CONTEXT] available=${formatMoney(availableMoney)} reserve=${formatMoney(reserve)}`);
  ns.tprint(`[AUG][STRATEGIC][APPLICABILITY] ${evaluation.applicability}`);
  ns.tprint(`[AUG][STRATEGIC][EVALUATION] status=${evaluation.status} diagnostic=${evaluation.diagnostic}`);
  ns.tprint(`[AUG][STRATEGIC][PLANNER] status=${evaluation.planningResult?.status ?? "not-called"}`);

  if (evaluation.planningRequest) {
    const request = evaluation.planningRequest;
    ns.tprint(`[AUG][STRATEGIC][REQUEST] snapshot=${request.snapshotObservedAt} available=${formatMoney(request.availableMoney)} reserve=${formatMoney(request.financialReserve)}`);
    ns.tprint(`[AUG][STRATEGIC][REQUEST] pricing standard=${request.pricing.standardPurchaseMultiplier} neuroFlux=${request.pricing.neuroFluxLevelMultiplier} soaMoney=${request.pricing.shadowsOfAnarchyPurchaseMultiplier} soaRep=${request.pricing.shadowsOfAnarchyReputationMultiplier}`);
  }

  if (evaluation.planningResult) {
    ns.tprint(`[AUG][STRATEGIC][PLANNER] ${evaluation.planningResult.explanation}`);
    printIssues(ns, "PLANNER-WARNING", evaluation.planningResult.warnings);
    printIssues(ns, "PLANNER-DIAGNOSTIC", evaluation.planningResult.errors);
  }

  const plan = evaluation.planningResult?.plan;
  if (plan) {
    ns.tprint(`[AUG][STRATEGIC][PLAN] id=${plan.planId} complete=${plan.complete} purchases=${plan.purchases.length}`);
    ns.tprint(`[AUG][STRATEGIC][PLAN] cost=${formatMoney(plan.totalProjectedCost)} spendable=${formatMoney(plan.spendableBudget)} remaining=${formatMoney(plan.projectedRemainingBudget)}`);
    ns.tprint(`[AUG][STRATEGIC][PLAN] alreadySatisfied=${plan.targetsAlreadySatisfied.length} satisfiedByPlan=${plan.targetsSatisfiedByPlan.length} blocked=${plan.blockedTargets.length} unknown=${plan.unknownFacts.length}`);
    for (const purchase of plan.purchases) {
      ns.tprint(`[AUG][STRATEGIC][PURCHASE-PROJECTION] ${purchase.sequenceIndex}. ${purchase.augmentationName} faction=${purchase.selectedFaction} projectedCost=${formatMoney(purchase.projectedPrice)}`);
    }
  }

  ns.tprint(`[AUG][STRATEGIC][OPPORTUNITIES] executable=${evaluation.executableOpportunities.length} theoretical=${evaluation.theoreticalOpportunities.length}`);
  for (const [kind, opportunities] of [
    ["EXECUTABLE", evaluation.executableOpportunities],
    ["THEORETICAL", evaluation.theoreticalOpportunities],
  ] as const) {
    for (const opportunity of opportunities) {
      ns.tprint(`[AUG][STRATEGIC][${kind}] id=${opportunity.id} cost=${formatMoney(opportunity.cost)} reserve=${formatMoney(opportunity.reserveRequired)}`);
      ns.tprint(`[AUG][STRATEGIC][${kind}] class=${opportunity.strategicClass} objectives=${opportunity.objectives?.join(",") ?? "none"}`);
      ns.tprint(`[AUG][STRATEGIC][${kind}] impact=${JSON.stringify(opportunity.impact)} eta=${opportunity.etaImpact ? JSON.stringify(opportunity.etaImpact) : "absent"} efficiency=${opportunity.efficiencyMetrics ? JSON.stringify(opportunity.efficiencyMetrics) : "absent"} genericScore=unavailable`);
      ns.tprint(`[AUG][STRATEGIC][TRACE] portfolio=${opportunity.traceability.portfolioId} snapshot=${opportunity.traceability.snapshotObservedAt} request=${opportunity.traceability.planningRequestId} result=${opportunity.traceability.planningResultStatus} plan=${opportunity.traceability.planId}`);
    }
  }

  for (const error of evaluation.errors) {
    ns.tprint(`[AUG][STRATEGIC][ERROR] ${error.message}`);
  }
}

function parseTargets(
  value: string | number | boolean | undefined
): readonly AugmentationPurchaseTarget[] | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const targets = value.split(",").map((entry): AugmentationPurchaseTarget | null => {
    const separator = entry.lastIndexOf("=");
    const name = (separator >= 0 ? entry.slice(0, separator) : entry).trim();
    const count = separator >= 0 ? Number(entry.slice(separator + 1).trim()) : 1;
    if (!name || !Number.isInteger(count) || count <= 0) return null;
    return Object.freeze({
      name,
      desiredFinalCount: count,
      includePrerequisites: true,
    });
  });
  return targets.some((target) => target === null)
    ? null
    : Object.freeze(targets.filter((target): target is AugmentationPurchaseTarget => target !== null));
}

function parseRequiredString(
  value: string | number | boolean | undefined
): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function parseStrategicClass(
  value: string | number | boolean | undefined
): StrategicClass | null {
  const parsed = parseRequiredString(value);
  return parsed && STRATEGIC_CLASSES.includes(parsed as StrategicClass)
    ? parsed as StrategicClass
    : null;
}

function parseNonNegativeNumber(
  value: string | number | boolean | undefined
): number | null {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string"
      ? Number(value)
      : NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function parsePositiveNumber(
  value: string | number | boolean | undefined
): number | null {
  const parsed = parseNonNegativeNumber(value);
  return parsed !== null && parsed > 0 ? parsed : null;
}

function formatTargets(targets: readonly AugmentationPurchaseTarget[]): string {
  return targets.map((target) => `${target.name}=>${target.desiredFinalCount}+prerequisites`).join("; ");
}

function printIssues(
  ns: NS,
  label: string,
  issues: readonly AugmentationPlanningIssue[]
): void {
  for (const issue of issues) {
    ns.tprint(`[AUG][STRATEGIC][${label}] ${issue.code} | ${issue.message}`);
  }
}

function formatMoney(value: number): string {
  if (Math.abs(value) >= 1_000_000_000_000) return `$${(value / 1_000_000_000_000).toFixed(3)}t`;
  if (Math.abs(value) >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(3)}b`;
  if (Math.abs(value) >= 1_000_000) return `$${(value / 1_000_000).toFixed(3)}m`;
  return `$${value.toFixed(2)}`;
}

function printUsage(ns: NS): void {
  ns.tprint("Usage: run framework/tools/augmentation-strategic-opportunity.js TARGETS GOAL OBJECTIVE CLASS [reserve] [availableMoney] [standardMultiplier] [portfolioId] [requiredJustification]");
  ns.tprint("Example: run framework/tools/augmentation-strategic-opportunity.js 'The Red Pill,NeuroFlux Governor=8' complete-bitnode acquire-augmentations progression 1000000000");
}
