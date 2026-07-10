import type { NS } from "@ns";
import { runRootEngine } from "../engines/root-engine";
import {
  analyzeInfrastructureUpgrades,
  type InfrastructureUpgradeOption,
} from "../infrastructure/infrastructure-upgrade-analyzer";

export interface InfrastructureReport {
  rootedServers: number;
  purchasedServers: number;
  purchasedServerRam: number;
  homeRam: number;
  totalRootedRam: number;
  upgradeOptions: InfrastructureUpgradeOption[];
  recommendation: InfrastructureUpgradeOption | null;
}

export function runInfrastructureManager(ns: NS): InfrastructureReport {
  runRootEngine(ns);
  const analysis = analyzeInfrastructureUpgrades(ns);

  return {
    rootedServers: analysis.rootedServerCount,
    purchasedServers: analysis.purchasedServerCount,
    purchasedServerRam: analysis.purchasedServerRam,
    homeRam: analysis.homeRam,
    totalRootedRam: analysis.totalRootedRam,
    upgradeOptions: analysis.options,
    recommendation: analysis.recommendation,
  };
}
