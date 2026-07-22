import type { NS } from "@ns";
import {
  ACCESS_PROGRAMS,
  compareAccessExpansionCandidates,
  planAccessPrograms,
  type AccessExpansionCandidate,
} from "../progression/access-program";
import { accessObservation, accessServer, assert, assertEqual } from "./access-test-fixtures";

type TestCase = Readonly<{ name: string; run: () => void }>;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "TOR prerequisite selected", run: testTorPlan },
    { name: "TOR waits without consuming reserve", run: testTorBudget },
    { name: "TOR capability unavailable", run: testTorUnavailable },
    { name: "one newly rootable server", run: testOneRootable },
    { name: "multiple newly rootable servers", run: testMultipleRootable },
    { name: "higher RAM wins before cost", run: testHigherRamWins },
    { name: "lower cost breaks impact tie", run: testCheapestTieBreak },
    { name: "no measurable expansion abstains", run: testNoGain },
    { name: "insufficient budget waits", run: testBudget },
    { name: "reserve is preserved", run: testReserve },
    { name: "planning is deterministic", run: testDeterministic },
    { name: "nothing required abstains", run: testNothingMissing },
    { name: "explicit prerequisite bridge", run: testPrerequisiteBridge },
  ];
  let failures = 0;
  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] access-program-plan: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] access-program-plan: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (failures > 0) throw new Error(`${failures} access planning test(s) failed.`);
  ns.tprint(`[TEST] access-program-plan: ${tests.length}/${tests.length} PASS.`);
}

function testTorPlan(): void {
  const plan = planAccessPrograms(accessObservation({ torOwned: false, torStatus: "absent", money: 500_000 }), 250_000);
  assertEqual(plan.status, "planned", "Expected affordable TOR plan.");
  assertEqual(plan.acquisition?.item.name, "TOR Router", "Expected TOR prerequisite.");
  assert((plan.acquisition?.prerequisiteProjectedRamGain ?? 0) > 0, "TOR must cite a concrete future RAM gain.");
}

function testTorBudget(): void {
  const plan = planAccessPrograms(accessObservation({ torOwned: false, torStatus: "absent", money: 449_999 }), 250_000);
  assertEqual(plan.status, "waiting-for-budget", "TOR must wait one dollar below the reserve boundary.");
  assertEqual(plan.acquisition?.item.name, "TOR Router", "Waiting plan must retain exact TOR intent.");
}

function testTorUnavailable(): void {
  const plan = planAccessPrograms(accessObservation({
    torOwned: false,
    torStatus: "unavailable",
    status: "unavailable",
    singularityAvailable: false,
    purchaseTorAvailable: false,
  }), 250_000);
  assertEqual(plan.status, "capability-unavailable", "Unavailable TOR mutation must remain distinct from affordability.");
  assertEqual(plan.acquisition, null, "Unavailable mutation must not produce an executable plan.");
}

function testOneRootable(): void {
  const plan = planAccessPrograms(accessObservation({ servers: [accessServer("alpha", 1, 8)] }), 0);
  assertEqual(plan.acquisition?.newlyRootableServers.map((server) => server.hostname).join(","), "alpha", "Expected alpha root impact.");
  assertEqual(plan.acquisition?.projectedUsableRamGain, 8, "Expected 8GB gain.");
}

function testMultipleRootable(): void {
  const plan = planAccessPrograms(accessObservation({ servers: [accessServer("alpha", 1, 8), accessServer("beta", 1, 32)] }), 0);
  assertEqual(plan.acquisition?.newlyRootableServers.length, 2, "Expected both one-port servers.");
  assertEqual(plan.acquisition?.projectedUsableRamGain, 40, "Expected aggregate RAM.");
}

function testHigherRamWins(): void {
  const low = candidate("BruteSSH.exe", 100, 8, 1);
  const high = candidate("FTPCrack.exe", 1_000, 64, 1);
  assertEqual([low, high].sort(compareAccessExpansionCandidates)[0]?.name, "FTPCrack.exe", "RAM gain must beat lower cost.");
}

function testCheapestTieBreak(): void {
  const plan = planAccessPrograms(accessObservation(), 0);
  assertEqual(plan.acquisition?.item.name, ACCESS_PROGRAMS[0], "Equal port impact must choose the cheapest program.");
}

function testNoGain(): void {
  const plan = planAccessPrograms(accessObservation({ servers: [accessServer("zero", 1, 0)] }), 0);
  assertEqual(plan.status, "no-measurable-root-expansion", "Zero-RAM-only network must abstain.");
  assertEqual(plan.acquisition, null, "No acquisition should be planned.");
}

function testBudget(): void {
  const plan = planAccessPrograms(accessObservation({ money: 600_000 }), 250_000);
  assertEqual(plan.status, "waiting-for-budget", "Spendable 350k must not buy BruteSSH.");
  assertEqual(plan.acquisition?.cost, 500_000, "The useful next item must remain explicit while waiting.");
}

function testReserve(): void {
  const blocked = planAccessPrograms(accessObservation({ money: 749_999 }), 250_000);
  const allowed = planAccessPrograms(accessObservation({ money: 750_000 }), 250_000);
  assertEqual(blocked.status, "waiting-for-budget", "One dollar below reserve boundary must wait.");
  assertEqual(allowed.status, "planned", "Exact reserve boundary is affordable.");
}

function testDeterministic(): void {
  const observation = accessObservation();
  const first = planAccessPrograms(observation, 250_000);
  const second = planAccessPrograms(observation, 250_000);
  assertEqual(JSON.stringify(first), JSON.stringify(second), "Identical facts must produce identical immutable output.");
  assert(Object.isFrozen(first) && Object.isFrozen(first.acquisition), "Plan and acquisition must be frozen.");
}

function testNothingMissing(): void {
  const plan = planAccessPrograms(accessObservation({ ownedPrograms: ACCESS_PROGRAMS }), 0);
  assertEqual(plan.status, "nothing-missing", "Complete program ownership must abstain.");
}

function testPrerequisiteBridge(): void {
  const plan = planAccessPrograms(accessObservation({ servers: [accessServer("beta", 2, 64)] }), 0);
  assertEqual(plan.status, "planned", "A bridge to the nearest observed two-port gain is justified.");
  assertEqual(plan.acquisition?.projectedUsableRamGain, 0, "Bridge has no hidden immediate gain.");
  assertEqual(plan.acquisition?.prerequisiteProjectedRamGain, 64, "Bridge must expose eventual measurable RAM.");
}

function candidate(name: string, cost: number, ram: number, count: number): AccessExpansionCandidate {
  const servers = Array.from({ length: count }, (_, index) => accessServer(`${name}-${index}`, 1, ram / count));
  const capabilities = Object.freeze({ torOwned: true, ownedPrograms: Object.freeze([]), portOpeners: 0 });
  return Object.freeze({
    kind: "program",
    name,
    canonicalOrder: ACCESS_PROGRAMS.indexOf(name as typeof ACCESS_PROGRAMS[number]) + 1,
    cost,
    capabilitiesBefore: capabilities,
    capabilitiesAfter: Object.freeze({ torOwned: true, ownedPrograms: Object.freeze([name]), portOpeners: 1 }),
    newlyRootableServers: Object.freeze(servers),
    projectedUsableRamGain: ram,
    projectedFreeRamGain: ram,
    prerequisiteForServers: Object.freeze([]),
    prerequisiteProjectedRamGain: 0,
    reason: "test",
  });
}
