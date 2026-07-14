import type { NS } from "@ns";
import { EarlyGameRuntimeProfileResolver } from "../early-game/early-game-runtime-profile-resolver";
import {
  createDefaultEarlyGameRuntimeProfiles,
  type EarlyGameCapabilityObservation,
  type EarlyGameRuntimeProfile,
} from "../early-game/early-game-runtime-model";

type TestCase = Readonly<{ name: string; run: () => void }>;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "fresh post-handoff selects minimal", run: testMinimal },
    { name: "multiple rooted hosts select distributed-lightweight", run: testDistributed },
    { name: "normal runtime reached", run: testNormal },
    { name: "ambiguous profile blocks mutation", run: testAmbiguous },
    { name: "blocked profile diagnostics", run: testBlocked },
  ];
  let failures = 0;
  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] early-game-runtime-profile-resolver: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] early-game-runtime-profile-resolver: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (failures > 0) throw new Error(`${failures} early-game profile resolver test(s) failed.`);
  ns.tprint(`[TEST] early-game-runtime-profile-resolver: ${tests.length}/${tests.length} PASS.`);
}

function testMinimal(): void {
  const result = resolve(observation({ homeMaxRam: 8, externalRootedRam: 0 }));
  assertEqual(result.status, "selected", "Expected selected.");
  assertEqual(result.selectedProfile?.id, "minimal", "Expected minimal.");
}

function testDistributed(): void {
  const result = resolve(observation({ homeMaxRam: 16, externalRootedRam: 8 }));
  assertEqual(result.selectedProfile?.id, "distributed-lightweight", "Expected distributed profile.");
}

function testNormal(): void {
  const result = resolve(observation({ homeMaxRam: 256, externalRootedRam: 32, normalRuntimeAvailable: true }));
  assertEqual(result.status, "normal-runtime", "Expected normal-runtime.");
}

function testAmbiguous(): void {
  const base = createDefaultEarlyGameRuntimeProfiles(16);
  const profiles = [
    base[0],
    base[1],
    { ...base[2], order: 20, minimumHomeRam: 16, minimumExternalRam: 8 },
  ];
  const result = new EarlyGameRuntimeProfileResolver().resolve(
    observation({ homeMaxRam: 16, externalRootedRam: 8 }),
    profiles
  );
  assertEqual(result.status, "ambiguous", "Expected ambiguous equal-order profiles.");
}

function testBlocked(): void {
  const profile: EarlyGameRuntimeProfile = {
    ...createDefaultEarlyGameRuntimeProfiles(16)[0],
    minimumHomeRam: 1024,
  };
  const result = new EarlyGameRuntimeProfileResolver().resolve(observation({ homeMaxRam: 8 }), [profile]);
  assertEqual(result.status, "blocked", "Expected blocked.");
  assert(result.candidates[0]?.blockers.length > 0, "Expected blockers.");
}

function resolve(observationValue: EarlyGameCapabilityObservation) {
  return new EarlyGameRuntimeProfileResolver().resolve(observationValue, createDefaultEarlyGameRuntimeProfiles(16));
}

function observation(overrides: Partial<EarlyGameCapabilityObservation> = {}): EarlyGameCapabilityObservation {
  return {
    id: "obs",
    observedAt: 1,
    homeMaxRam: 8,
    homeUsedRam: 1,
    homeFreeRam: 7,
    homeReserve: 16,
    discoveredServers: ["home"],
    servers: [],
    rootedServers: ["home"],
    rootableServers: [],
    totalRootedRam: 8,
    rootedFreeRam: 7,
    externalRootedRam: 0,
    externalFreeRam: 0,
    availablePortPrograms: [],
    hackingLevel: 1,
    hackableServers: ["n00dles"],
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

function assert(value: boolean, message: string): void {
  if (!value) throw new Error(message);
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
}
