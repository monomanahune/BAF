import type { NS } from "@ns";
import { EarlyGameTargetPolicy } from "../early-game/early-game-target-policy";
import type { EarlyGameCapabilityObservation } from "../early-game/early-game-runtime-model";

type TestCase = Readonly<{ name: string; run: () => void }>;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "XP mode deterministic target", run: testXpMode },
    { name: "money mode deterministic target", run: testMoneyMode },
    { name: "balanced mode explicit rule", run: testBalancedMode },
    { name: "current target kept below threshold", run: testKeepCurrent },
    { name: "invalid current target changes immediately", run: testInvalidCurrent },
  ];
  let failures = 0;
  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] early-game-target-policy: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] early-game-target-policy: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (failures > 0) throw new Error(`${failures} early-game target policy test(s) failed.`);
  ns.tprint(`[TEST] early-game-target-policy: ${tests.length}/${tests.length} PASS.`);
}

function testXpMode(): void {
  const result = select("xp", null, 0.1);
  assertEqual(result.selectedTarget, "joesguns", "Expected XP target.");
}

function testMoneyMode(): void {
  const result = select("money", null, 0.1);
  assertEqual(result.selectedTarget, "foodnstuff", "Expected money target.");
}

function testBalancedMode(): void {
  const result = select("balanced", null, 0.1);
  assertEqual(result.selectedTarget, "foodnstuff", "Expected balanced target from 70/30 money/XP rule.");
}

function testKeepCurrent(): void {
  const result = select("money", "sigma-cosmetics", 10);
  assertEqual(result.selectedTarget, "sigma-cosmetics", "Expected current target kept.");
  assertEqual(result.keptCurrentTarget, true, "Expected hysteresis keep.");
}

function testInvalidCurrent(): void {
  const result = select("money", "nectar-net", 10);
  assertEqual(result.selectedTarget, "foodnstuff", "Expected invalid current target replaced.");
}

function select(mode: "xp" | "money" | "balanced", currentTarget: string | null, threshold: number) {
  return new EarlyGameTargetPolicy(fakeNs()).select(observation(currentTarget), {
    mode,
    currentTarget,
    minimumImprovementRatio: threshold,
  });
}

function fakeNs(): NS {
  const servers = ["home", "foodnstuff", "joesguns", "sigma-cosmetics", "nectar-net"];
  const maxMoney: Record<string, number> = {
    home: 0,
    foodnstuff: 1_000_000,
    joesguns: 100_000,
    "sigma-cosmetics": 900_000,
    "nectar-net": 0,
  };
  const required: Record<string, number> = {
    home: 1,
    foodnstuff: 1,
    joesguns: 1,
    "sigma-cosmetics": 1,
    "nectar-net": 1,
  };
  const minSec: Record<string, number> = {
    home: 1,
    foodnstuff: 5,
    joesguns: 50,
    "sigma-cosmetics": 5,
    "nectar-net": 1,
  };

  return {
    scan: (host: string) => host === "home" ? servers.filter((server) => server !== "home") : ["home"],
    hasRootAccess: (host: string) => host !== "nectar-net",
    getServerMaxMoney: (host: string) => maxMoney[host] ?? 0,
    getServerRequiredHackingLevel: (host: string) => required[host] ?? 1,
    getHackingLevel: () => 10,
    hackAnalyzeChance: (host: string) => host === "joesguns" ? 0.95 : 1,
    hackAnalyze: (host: string) => host === "foodnstuff" ? 0.01 : host === "sigma-cosmetics" ? 0.009 : 0.001,
    getHackTime: () => 1_000,
    getGrowTime: () => 1_000,
    getWeakenTime: (host: string) => host === "joesguns" ? 1_000 : 10_000,
    getServerMinSecurityLevel: (host: string) => minSec[host] ?? 1,
  } as unknown as NS;
}

function observation(currentTarget: string | null): EarlyGameCapabilityObservation {
  const serverNames = ["home", "foodnstuff", "joesguns", "sigma-cosmetics", "nectar-net"];
  return {
    id: "obs",
    observedAt: 1,
    homeMaxRam: 16,
    homeUsedRam: 0,
    homeFreeRam: 16,
    homeReserve: 4,
    discoveredServers: serverNames,
    servers: serverNames.map((hostname) => ({
      hostname,
      maxRam: hostname === "home" ? 16 : 8,
      usedRam: 0,
      freeRam: hostname === "home" ? 16 : 8,
      rooted: hostname !== "nectar-net",
      rootable: false,
      requiredPorts: 0,
      requiredHackingLevel: 1,
      maxMoney: hostname === "nectar-net" || hostname === "home" ? 0 : 1,
      hackable: hostname !== "home" && hostname !== "nectar-net",
      workerScriptsPresent: [],
    })),
    rootedServers: serverNames.filter((host) => host !== "nectar-net"),
    rootableServers: [],
    totalRootedRam: 40,
    rootedFreeRam: 40,
    externalRootedRam: 24,
    externalFreeRam: 24,
    availablePortPrograms: [],
    hackingLevel: 10,
    hackableServers: ["foodnstuff", "joesguns", "sigma-cosmetics"],
    managedProcesses: [],
    deployedScripts: [],
    currentTarget,
    scriptRam: [],
    normalRuntimeAvailable: false,
    warnings: [],
    errors: [],
  };
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
}
