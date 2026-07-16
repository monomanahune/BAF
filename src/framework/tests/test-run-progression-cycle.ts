import type { NS } from "@ns";
import { resolveRunProgressionCycle } from "../progression/run-progression-cycle";
import type { AccessProgramObservation } from "../progression/access-program";
import { ACCESS_PROGRAMS } from "../progression/access-program";

export async function main(ns: NS): Promise<void> {
  const tests: readonly { name: string; run: () => void }[] = [
    { name: "programs precede factions", run: testProgramsFirst },
    { name: "faction access precedes reputation", run: testFactionAccess },
    { name: "reputation precedes portfolio", run: testFactionReputation },
    { name: "portfolio precedes reset", run: testPortfolio },
    { name: "reset readiness selects installation", run: testResetReady },
    { name: "Daedalus is deferred until repeatable cycle completes", run: testFinalProgression },
  ];
  let failures = 0;
  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] run-progression-cycle: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] run-progression-cycle: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (failures > 0) throw new Error(`${failures} run progression test(s) failed.`);
}

function testProgramsFirst(): void {
  assertPhase(observation({ accessPrograms: access([]) }), "access-capability");
}

function testFactionAccess(): void {
  assertPhase(observation({ relevantFactionsJoined: false }), "faction-access");
}

function testFactionReputation(): void {
  assertPhase(observation({ factionReputationSatisfied: false }), "faction-reputation");
}

function testPortfolio(): void {
  assertPhase(observation({ augmentationPortfolioSatisfied: false }), "augmentation-acquisition");
}

function testResetReady(): void {
  assertPhase(observation({ purchasedAugmentationCount: 3, resetReady: true }), "installation-and-restart");
}

function testFinalProgression(): void {
  const result = resolveRunProgressionCycle(observation({ productiveRuntime: true }));
  assertEqual(result.phase, "final-bitnode-progression", "Expected final progression.");
  assert(result.explanation.includes("Daedalus"), "Expected final milestones to become relevant only now.");
}

function observation(overrides: Partial<Parameters<typeof resolveRunProgressionCycle>[0]> = {}) {
  return {
    accessPrograms: access(ACCESS_PROGRAMS),
    requiredPrograms: ACCESS_PROGRAMS,
    relevantFactionsJoined: true,
    relevantFactionInvited: false,
    factionReputationSatisfied: true,
    augmentationPortfolioSatisfied: true,
    purchasedAugmentationCount: 0,
    resetReady: false,
    productiveRuntime: true,
    blockers: [],
    ...overrides,
  };
}

function access(ownedPrograms: readonly string[]): AccessProgramObservation {
  return {
    observedAt: 1,
    torOwned: true,
    ownedPrograms,
    availablePrograms: [],
    money: 1_000_000_000,
    singularityAvailable: true,
    warnings: [],
  };
}

function assertPhase(
  input: Parameters<typeof resolveRunProgressionCycle>[0],
  expected: ReturnType<typeof resolveRunProgressionCycle>["phase"]
): void {
  assertEqual(resolveRunProgressionCycle(input).phase, expected, `Expected ${expected}.`);
}

function assert(value: boolean, message: string): void {
  if (!value) throw new Error(message);
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
}
