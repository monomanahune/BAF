import type { NS } from "@ns";
import { analyzeInfrastructureUpgrades } from "../infrastructure/infrastructure-upgrade-analyzer";
import { planPurchasedServers } from "../infrastructure/purchased-server-planner";

export async function main(ns: NS): Promise<void> {
  const analysis = analyzeInfrastructureUpgrades(ns);
  const budget = getBudget(ns);
  const plan = planPurchasedServers(ns, {
    budget,
    recommendations: analysis.options,
  });

  ns.tprint("[PURCHASED] Investment plan");
  ns.tprint(`  ${padLabel("Budget")}${formatMoney(plan.budget)}`);
  ns.tprint(`  ${padLabel("Total cost")}${formatMoney(plan.totalCost)}`);
  ns.tprint(`  ${padLabel("Remaining")}${formatMoney(plan.remainingBudget)}`);
  ns.tprint(`  ${padLabel("RAM gain")}${formatRam(plan.totalRamGain)}`);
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

  if (typeof rawBudget === "number" && Number.isFinite(rawBudget) && rawBudget >= 0) {
    return rawBudget;
  }

  if (typeof rawBudget === "string") {
    const parsed = Number(rawBudget);

    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }

  return ns.getServerMoneyAvailable("home");
}

function formatRam(ram: number): string {
  if (ram >= 1024) {
    return `${(ram / 1024).toFixed(1)}TB`;
  }

  return `${ram.toFixed(1)}GB`;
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
  return `${label.padEnd(12, " ")}: `;
}
