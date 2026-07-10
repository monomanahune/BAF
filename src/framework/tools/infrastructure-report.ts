import type { NS } from "@ns";
import { analyzeInfrastructureUpgrades } from "../infrastructure/infrastructure-upgrade-analyzer";

export async function main(ns: NS): Promise<void> {
  const report = analyzeInfrastructureUpgrades(ns);

  ns.tprint("[INFRA] Capacity");
  ns.tprint(`  ${padLabel("Rooted servers")}${report.rootedServerCount}`);
  ns.tprint(`  ${padLabel("Purchased servers")}${report.purchasedServerCount}`);
  ns.tprint(`  ${padLabel("Purchased RAM")}${formatRam(report.purchasedServerRam)}`);
  ns.tprint(`  ${padLabel("Home RAM")}${formatRam(report.homeRam)}`);
  ns.tprint(`  ${padLabel("Total rooted RAM")}${formatRam(report.totalRootedRam)}`);

  ns.tprint("[INFRA] Upgrade options");
  ns.tprint(
    `  ${pad("Option", 29)} ${pad("Cost", 12)} ${pad("Gain", 10)} ` +
      `${pad("Gain/$t", 10)} ${pad("Ready", 5)} Reason`
  );

  for (const option of report.options) {
    ns.tprint(
      `  ${pad(option.type, 29)} ${pad(formatMoney(option.cost), 12)} ` +
        `${pad(formatRam(option.ramGain), 10)} ` +
        `${pad(formatRamPerTrillion(option.efficiency), 10)} ` +
        `${pad(option.affordable ? "yes" : "no", 5)} ${option.reason}`
    );
  }

  if (!report.recommendation) {
    ns.tprint("[INFRA] Recommendation");
    ns.tprint("  None available.");
    return;
  }

  ns.tprint("[INFRA] Recommendation");
  ns.tprint(`  ${report.recommendation.type}`);
  ns.tprint(`  ${report.recommendation.reason}`);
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

function pad(value: string, length: number): string {
  return value.padEnd(length, " ");
}

function padLabel(label: string): string {
  return `${label.padEnd(20, " ")}: `;
}
