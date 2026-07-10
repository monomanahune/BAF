import type { NS } from "@ns";
import { getAllServers, getRootedServers } from "../common/network";

export type InfrastructureUpgradeType =
  | "home-ram"
  | "purchased-server"
  | "purchased-server-replacement";

export interface InfrastructureUpgradeOption {
  type: InfrastructureUpgradeType;
  cost: number;
  ramGain: number;
  efficiency: number;
  affordable: boolean;
  reason: string;
}

export interface InfrastructureUpgradeAnalysis {
  rootedServerCount: number;
  purchasedServerCount: number;
  purchasedServerRam: number;
  homeRam: number;
  totalRootedRam: number;
  options: InfrastructureUpgradeOption[];
  recommendation: InfrastructureUpgradeOption | null;
}

export function analyzeInfrastructureUpgrades(ns: NS): InfrastructureUpgradeAnalysis {
  const allServers = getAllServers(ns);
  const rootedServers = getRootedServers(ns, allServers);
  const purchasedServers = ns.cloud.getServerNames();
  const money = ns.getServerMoneyAvailable("home");

  const options = [
    analyzeHomeRamUpgrade(ns, money),
    analyzePurchasedServer(ns, money, purchasedServers),
    analyzePurchasedServerReplacement(ns, money, purchasedServers),
  ].filter((option): option is InfrastructureUpgradeOption => option !== null);

  return {
    rootedServerCount: rootedServers.length,
    purchasedServerCount: purchasedServers.length,
    purchasedServerRam: sumServerRam(ns, purchasedServers),
    homeRam: ns.getServerMaxRam("home"),
    totalRootedRam: sumServerRam(ns, rootedServers),
    options,
    recommendation: selectRecommendation(options),
  };
}

function analyzeHomeRamUpgrade(ns: NS, money: number): InfrastructureUpgradeOption | null {
  const cost = getHomeRamUpgradeCost(ns);

  if (cost === null) {
    return null;
  }

  const ramGain = ns.getServerMaxRam("home");

  return {
    type: "home-ram",
    cost,
    ramGain,
    efficiency: calculateEfficiency(ramGain, cost),
    affordable: money >= cost,
    reason: `Upgrade home RAM from ${formatRam(ramGain)} to ${formatRam(ramGain * 2)}.`,
  };
}

function analyzePurchasedServer(
  ns: NS,
  money: number,
  purchasedServers: string[]
): InfrastructureUpgradeOption | null {
  const limit = ns.cloud.getServerLimit();

  if (purchasedServers.length >= limit) {
    return null;
  }

  const ram = selectPurchasedServerRam(ns, money);
  const cost = ns.cloud.getServerCost(ram);

  return {
    type: "purchased-server",
    cost,
    ramGain: ram,
    efficiency: calculateEfficiency(ram, cost),
    affordable: money >= cost,
    reason: `Buy a new purchased server with ${formatRam(ram)} RAM (${purchasedServers.length}/${limit} used).`,
  };
}

function analyzePurchasedServerReplacement(
  ns: NS,
  money: number,
  purchasedServers: string[]
): InfrastructureUpgradeOption | null {
  const limit = ns.cloud.getServerLimit();

  if (purchasedServers.length < limit || purchasedServers.length === 0) {
    return null;
  }

  const smallestServer = purchasedServers
    .map((server) => ({ server, ram: ns.getServerMaxRam(server) }))
    .sort((a, b) => a.ram - b.ram)[0];

  if (!smallestServer) {
    return null;
  }

  const maxRam = ns.cloud.getRamLimit();
  const replacementRam = Math.min(maxRam, Math.max(2, smallestServer.ram * 2));

  if (replacementRam <= smallestServer.ram) {
    return null;
  }

  const cost = ns.cloud.getServerUpgradeCost(smallestServer.server, replacementRam);

  if (cost <= 0) {
    return null;
  }

  const ramGain = replacementRam - smallestServer.ram;

  return {
    type: "purchased-server-replacement",
    cost,
    ramGain,
    efficiency: calculateEfficiency(ramGain, cost),
    affordable: money >= cost,
    reason: `Replace ${smallestServer.server} (${formatRam(smallestServer.ram)}) with ${formatRam(replacementRam)}.`,
  };
}

function selectPurchasedServerRam(ns: NS, money: number): number {
  const maxRam = ns.cloud.getRamLimit();
  let ram = 2;
  let selected = 2;

  while (ram <= maxRam) {
    if (ns.cloud.getServerCost(ram) <= money) {
      selected = ram;
    }

    ram *= 2;
  }

  return selected;
}

function selectRecommendation(
  options: InfrastructureUpgradeOption[]
): InfrastructureUpgradeOption | null {
  const affordable = options.filter((option) => option.affordable && option.ramGain > 0);
  const candidates = affordable.length > 0
    ? affordable
    : options.filter((option) => option.ramGain > 0);

  return candidates.sort((a, b) => b.efficiency - a.efficiency)[0] ?? null;
}

function getHomeRamUpgradeCost(ns: NS): number | null {
  const singularity = (ns as unknown as { singularity?: Partial<NS["singularity"]> }).singularity;

  if (typeof singularity?.getUpgradeHomeRamCost !== "function") {
    return null;
  }

  try {
    return singularity.getUpgradeHomeRamCost();
  } catch {
    return null;
  }
}

function sumServerRam(ns: NS, servers: string[]): number {
  return servers.reduce((total, server) => total + ns.getServerMaxRam(server), 0);
}

function calculateEfficiency(ramGain: number, cost: number): number {
  if (cost <= 0) {
    return 0;
  }

  return ramGain / cost;
}

function formatRam(ram: number): string {
  if (ram >= 1024) {
    return `${(ram / 1024).toFixed(1)}TB`;
  }

  return `${ram.toFixed(1)}GB`;
}
