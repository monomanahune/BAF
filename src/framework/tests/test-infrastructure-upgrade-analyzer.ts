import type { NS } from "@ns";
import { analyzeInfrastructureUpgrades } from "../infrastructure/infrastructure-upgrade-analyzer";

export async function main(ns: NS): Promise<void> {
  runInfrastructureUpgradeAnalyzerTest();
  ns.tprint("Infrastructure upgrade analyzer regression test passed.");
}

function runInfrastructureUpgradeAnalyzerTest(): void {
  const fakeNs = createInfrastructureNs();
  const analysis = analyzeInfrastructureUpgrades(fakeNs);

  if (analysis.rootedServerCount !== 4) {
    throw new Error(`Expected 4 rooted servers, got ${analysis.rootedServerCount}.`);
  }

  if (analysis.purchasedServerCount !== 2) {
    throw new Error(`Expected 2 purchased servers, got ${analysis.purchasedServerCount}.`);
  }

  if (analysis.purchasedServerRam !== 96) {
    throw new Error(`Expected 96GB purchased RAM, got ${analysis.purchasedServerRam}.`);
  }

  if (analysis.homeRam !== 64) {
    throw new Error(`Expected 64GB home RAM, got ${analysis.homeRam}.`);
  }

  if (analysis.totalRootedRam !== 176) {
    throw new Error(`Expected 176GB total rooted RAM, got ${analysis.totalRootedRam}.`);
  }

  if (!analysis.options.some((option) => option.type === "home-ram")) {
    throw new Error("Expected home RAM upgrade option.");
  }

  if (!analysis.options.some((option) => option.type === "purchased-server-replacement")) {
    throw new Error("Expected purchased server replacement option when limit is reached.");
  }

  if (analysis.options.some((option) => option.type === "purchased-server")) {
    throw new Error("Did not expect new purchased server option when limit is reached.");
  }

  if (analysis.recommendation?.type !== "purchased-server-replacement") {
    throw new Error(
      `Expected replacement recommendation, got ${analysis.recommendation?.type ?? "none"}.`
    );
  }
}

function createInfrastructureNs(): NS {
  const graph: Record<string, string[]> = {
    home: ["n00dles", "pserv-0", "pserv-1"],
    n00dles: ["home"],
    "pserv-0": ["home"],
    "pserv-1": ["home"],
  };

  const ram: Record<string, number> = {
    home: 64,
    n00dles: 16,
    "pserv-0": 32,
    "pserv-1": 64,
  };

  return {
    scan: (server: string) => graph[server] ?? [],
    hasRootAccess: () => true,
    getServerMaxRam: (server: string) => ram[server] ?? 0,
    getServerMoneyAvailable: () => 1_000_000,
    cloud: {
      getServerNames: () => ["pserv-0", "pserv-1"],
      getServerLimit: () => 2,
      getRamLimit: () => 1024,
      getServerCost: (serverRam: number) => serverRam * 1_000,
      getServerUpgradeCost: (_server: string, serverRam: number) => serverRam * 1_000,
    },
    singularity: {
      getUpgradeHomeRamCost: () => 256_000,
    },
  } as unknown as NS;
}
