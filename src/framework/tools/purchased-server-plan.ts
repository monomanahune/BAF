import type { NS } from "@ns";
import { analyzeInfrastructureUpgrades } from "../infrastructure/infrastructure-upgrade-analyzer";
import { planPurchasedServers } from "../infrastructure/purchased-server-planner";

export async function main(ns: NS): Promise<void> {
  const analysis = analyzeInfrastructureUpgrades(ns);
  const budget = getBudget(ns);
  const reserve = getReserve(ns);
  const plan = planPurchasedServers(ns, {
    budget,
    reserve,
    recommendations: analysis.options,
  });

  ns.tprint("[PURCHASED] Investment plan");
  ns.tprint(`  ${padLabel("Budget")}${formatMoney(plan.budget)}`);
  ns.tprint(`  ${padLabel("Reserve")}${formatMoney(plan.reserve)}`);
  ns.tprint(`  ${padLabel("Spendable")}${formatMoney(plan.spendableBudget)}`);
  ns.tprint(`  ${padLabel("Total cost")}${formatMoney(plan.totalCost)}`);
  ns.tprint(`  ${padLabel("Remaining")}${formatMoney(plan.remainingBudget)}`);
  ns.tprint(`  ${padLabel("Current RAM")}${formatRam(plan.currentPurchasedRam)}`);
  ns.tprint(`  ${padLabel("Projected RAM")}${formatRam(plan.projectedPurchasedRam)}`);
  ns.tprint(`  ${padLabel("Net RAM gain")}${formatRam(plan.netRamGain)}`);
  ns.tprint(`  ${padLabel("Efficiency")}${formatRamPerTrillion(plan.efficiency)} / $1t`);
  ns.tprint(`  ${padLabel("Slots")}${plan.slotsUsedBefore} -> ${plan.slotsUsedAfter}`);
  ns.tprint(`  ${padLabel("Actions")}${plan.steps.length}`);
  ns.tprint(`  ${plan.reason}`);

  if (plan.steps.length === 0) {
    return;
  }

  ns.tprint("[PURCHASED] Steps");
  ns.tprint(
    `  ${pad("#", 3)} ${pad("Action", 8)} ${pad("Host", 18)} ` +
      `${pad("Target", 10)} ${pad("Gain", 10)} ${pad("Cost", 12)} Reason`
  );

  plan.steps.forEach((step, index) => {
    ns.tprint(
      `  ${pad(String(index + 1), 3)} ${pad(step.type, 8)} ` +
        `${pad(step.host ?? "-", 18)} ${pad(formatRam(step.targetRam), 10)} ` +
        `${pad(formatRam(step.ramGain), 10)} ${pad(formatMoney(step.cost), 12)} ` +
        step.reason
    );
  });
}

function getBudget(ns: NS): number {
  const rawBudget = ns.args[0];

  return parseNonNegativeNumber(rawBudget) ?? ns.getServerMoneyAvailable("home");
}

function getReserve(ns: NS): number {
  const rawReserve = ns.args[1];

  return parseNonNegativeNumber(rawReserve) ?? 0;
}

function parseNonNegativeNumber(value: string | number | boolean): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number(value);

    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }

  return null;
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

function pad(value: string, length: number): string {
  return value.padEnd(length, " ");
}

function padLabel(label: string): string {
  return `${label.padEnd(14, " ")}: `;
}
