import type { NS } from "@ns";
import { analyzeInfrastructureUpgrades } from "../infrastructure/infrastructure-upgrade-analyzer";

export async function main(ns: NS): Promise<void> {
  const report = analyzeInfrastructureUpgrades(ns);

  ns.tprint(
    `[INFRA] rooted=${report.rootedServerCount} purchased=${report.purchasedServerCount} ` +
      `purchasedRam=${formatRam(report.purchasedServerRam)} homeRam=${formatRam(report.homeRam)} ` +
      `totalRootedRam=${formatRam(report.totalRootedRam)}`
  );

  for (const option of report.options) {
    ns.tprint(
      `[INFRA][OPTION] ${option.type} cost=${formatMoney(option.cost)} ` +
        `gain=${formatRam(option.ramGain)} efficiency=${option.efficiency.toExponential(3)} ` +
        `affordable=${option.affordable} | ${option.reason}`
    );
  }

  if (!report.recommendation) {
    ns.tprint("[INFRA][RECOMMENDATION] none available.");
    return;
  }

  ns.tprint(
    `[INFRA][RECOMMENDATION] ${report.recommendation.type} | ` +
      `${report.recommendation.reason}`
  );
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
