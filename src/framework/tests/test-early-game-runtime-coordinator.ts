import type { NS } from "@ns";
import { EarlyGameRuntimeCoordinator } from "../early-game/early-game-runtime-coordinator";
import { createDefaultEarlyGameRuntimeConfiguration, type EarlyGameCapabilityObservation } from "../early-game/early-game-runtime-model";

type TestCase = Readonly<{ name: string; run: () => Promise<void> }>;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "distributed dry-run plans all hosts", run: testDistributedDryRun },
    { name: "normal-runtime abstains", run: testNormalRuntime },
    { name: "no purchase APIs called", run: testNoPurchases },
  ];
  let failures = 0;
  for (const test of tests) {
    try {
      await test.run();
      ns.tprint(`[TEST][PASS] early-game-runtime-coordinator: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] early-game-runtime-coordinator: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (failures > 0) throw new Error(`${failures} early-game coordinator test(s) failed.`);
  ns.tprint(`[TEST] early-game-runtime-coordinator: ${tests.length}/${tests.length} PASS.`);
}

async function testDistributedDryRun(): Promise<void> {
  const result = await coordinator(observation({ homeMaxRam: 16, externalRootedRam: 16 })).runIfEarlyGame({ dryRun: true });
  assertEqual(result.status, "progressed", "Dry-run still reports planned progress.");
  assertEqual(result.profileResolution.selectedProfile?.id, "distributed-lightweight", "Expected distributed profile.");
  assertEqual(result.deploymentPlan?.eligibleHosts.length, 3, "Expected all rooted hosts.");
}

async function testNormalRuntime(): Promise<void> {
  const result = await coordinator(observation({ homeMaxRam: 256, externalRootedRam: 32, normalRuntimeAvailable: true })).runIfEarlyGame({ dryRun: true });
  assertEqual(result.status, "normal-runtime-reached", "Expected normal-runtime reached.");
  assertEqual(result.deploymentPlan, null, "Expected no early-game deployment.");
}

async function testNoPurchases(): Promise<void> {
  const calls: string[] = [];
  await coordinator(observation({ homeMaxRam: 16, externalRootedRam: 16 }), calls).runIfEarlyGame({ dryRun: true });
  assertEqual(calls.length, 0, "Expected no purchase API calls.");
}

function coordinator(observationValue: EarlyGameCapabilityObservation, purchaseCalls: string[] = []): EarlyGameRuntimeCoordinator {
  const ns = {
    scan: (host: string) => host === "home" ? ["alpha", "beta"] : ["home"],
    fileExists: () => true,
    getScriptRam: () => 1.75,
    getServerMaxRam: () => 0,
    getServerUsedRam: () => 0,
    getServerNumPortsRequired: () => 0,
    getServerRequiredHackingLevel: () => 1,
    getServerMaxMoney: (host: string) => host === "home" ? 0 : 100_000,
    hasRootAccess: () => true,
    getHackingLevel: () => 10,
    ps: () => [],
    hackAnalyzeChance: () => 1,
    hackAnalyze: () => 0.01,
    getHackTime: () => 1_000,
    getGrowTime: () => 1_000,
    getWeakenTime: () => 1_000,
    getServerMinSecurityLevel: () => 1,
    purchaseTor: () => { purchaseCalls.push("purchaseTor"); return false; },
    purchaseProgram: (program: string) => { purchaseCalls.push(`purchaseProgram:${program}`); return false; },
  } as unknown as NS;

  return new EarlyGameRuntimeCoordinator(
    ns,
    createDefaultEarlyGameRuntimeConfiguration({ dryRun: true, homeReserve: 4 }),
    { observe: () => observationValue },
    undefined,
    undefined,
    undefined,
    () => 1_000
  );
}

function observation(overrides: Partial<EarlyGameCapabilityObservation> = {}): EarlyGameCapabilityObservation {
  const servers = [
    server("home", overrides.homeMaxRam ?? 16),
    server("alpha", 8),
    server("beta", 8),
  ];
  return {
    id: "obs",
    observedAt: 1,
    homeMaxRam: 16,
    homeUsedRam: 0,
    homeFreeRam: 16,
    homeReserve: 4,
    discoveredServers: ["home", "alpha", "beta"],
    servers,
    rootedServers: ["home", "alpha", "beta"],
    rootableServers: [],
    totalRootedRam: 32,
    rootedFreeRam: 32,
    externalRootedRam: 16,
    externalFreeRam: 16,
    availablePortPrograms: [],
    hackingLevel: 10,
    hackableServers: ["alpha", "beta"],
    managedProcesses: [],
    deployedScripts: [],
    currentTarget: null,
    scriptRam: [
      { script: "farm-xp.js", ram: 1.75, available: true },
      { script: "loop.js", ram: 5.25, available: true },
    ],
    normalRuntimeAvailable: false,
    warnings: [],
    errors: [],
    ...overrides,
  };
}

function server(hostname: string, maxRam: number) {
  return {
    hostname,
    maxRam,
    usedRam: 0,
    freeRam: maxRam,
    rooted: true,
    rootable: false,
    requiredPorts: 0,
    requiredHackingLevel: 1,
    maxMoney: hostname === "home" ? 0 : 100_000,
    hackable: hostname !== "home",
    workerScriptsPresent: [],
  };
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
}
