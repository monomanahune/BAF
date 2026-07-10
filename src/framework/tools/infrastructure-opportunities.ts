import type { NS } from "@ns";
import { InfrastructureStrategicOpportunityEvaluator } from "../infrastructure/infrastructure-strategic-opportunity-evaluator";
import type { StrategicEvaluationContext } from "../strategy/strategic-decision";

export async function main(ns: NS): Promise<void> {
  const context = getContext(ns);
  const evaluator = new InfrastructureStrategicOpportunityEvaluator(ns);
  const evaluation = evaluator.evaluateInfrastructureOpportunities(context);

  ns.tprint("[STRATEGY][INFRA] Evaluation");
  ns.tprint(`  ${padLabel("Available")}${formatMoney(evaluation.availableMoney)}`);
  ns.tprint(`  ${padLabel("Reserve")}${formatMoney(evaluation.requiredReserve)}`);
  ns.tprint(`  ${padLabel("Spendable")}${formatMoney(evaluation.spendableBudget)}`);
  ns.tprint(`  ${padLabel("Plan cost")}${formatMoney(evaluation.purchasedServerPlan.totalCost)}`);
  ns.tprint(`  ${padLabel("Horizon")}${context.horizonSeconds}s`);
  ns.tprint(`  ${padLabel("Rooted RAM")}${formatRam(evaluation.report.totalRootedRam)}`);

  if (evaluation.opportunities.length === 0) {
    ns.tprint(`  ${padLabel("Result")}No opportunity`);
    ns.tprint(`  ${padLabel("Reason")}${evaluation.skippedReason ?? "No reason provided."}`);
    return;
  }

  for (const opportunity of evaluation.opportunities) {
    ns.tprint("[STRATEGY][INFRA] Opportunity");
    ns.tprint(`  ${padLabel("Id")}${opportunity.id}`);
    ns.tprint(`  ${padLabel("Title")}${opportunity.title}`);
    ns.tprint(`  ${padLabel("Plan cost")}${formatMoney(opportunity.planCost)}`);
    ns.tprint(`  ${padLabel("Affordable")}${opportunity.affordable ? "yes" : "no"}`);
    ns.tprint(`  ${padLabel("Current RAM")}${formatRam(opportunity.currentPurchasedRam)}`);
    ns.tprint(`  ${padLabel("Projected RAM")}${formatRam(opportunity.projectedPurchasedRam)}`);
    ns.tprint(`  ${padLabel("Net gain")}${formatRam(opportunity.netRamGain)}`);
    ns.tprint(`  ${padLabel("Capacity +")}${formatPercent(opportunity.relativeCapacityIncrease)}`);
    ns.tprint(`  ${padLabel("Efficiency")}${formatRamPerTrillion(opportunity.ramEfficiency)} / $1t`);
    ns.tprint(`  ${padLabel("Reason")}${opportunity.reason}`);
  }
}

function getContext(ns: NS): StrategicEvaluationContext {
  return {
    availableMoney: getNumberFlag(ns, "--budget") ?? ns.getServerMoneyAvailable("home"),
    financialReserve: getNumberFlag(ns, "--reserve") ?? 0,
    horizonSeconds: getNumberFlag(ns, "--horizon") ?? 3_600,
  };
}

function getNumberFlag(ns: NS, name: string): number | null {
  const prefix = `${name}=`;
  const value = ns.args.map((arg) => String(arg)).find((arg) => arg.startsWith(prefix));

  if (!value) {
    return null;
  }

  const parsed = Number(value.slice(prefix.length));

  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function formatRam(ram: number): string {
  if (ram >= 1024) {
    return `${(ram / 1024).toFixed(1)}TB`;
  }

  return `${ram.toFixed(1)}GB`;
}

function formatRamPerTrillion(efficiency: number): string {
  const terabytesPerTrillion = (efficiency * 1_000_000_000_000) / 1024;

  if (terabytesPerTrillion >= 100) {
    return `${terabytesPerTrillion.toFixed(0)}TB`;
  }

  if (terabytesPerTrillion >= 10) {
    return `${terabytesPerTrillion.toFixed(1)}TB`;
  }

  return `${terabytesPerTrillion.toFixed(2)}TB`;
}

function formatMoney(value: number): string {
  if (value >= 1_000_000_000_000) {
    return `$${(value / 1_000_000_000_000).toFixed(3)}t`;
  }

  if (value >= 1_000_000_000) {
    return `$${(value / 1_000_000_000).toFixed(3)}b`;
  }

  if (value >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(3)}m`;
  }

  return `$${value.toFixed(0)}`;
}

function formatPercent(value: number): string {
  return `${(value * 100).toFixed(2)}%`;
}

function padLabel(label: string): string {
  return `${label.padEnd(13, " ")}: `;
}
