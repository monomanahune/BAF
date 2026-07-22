import type { NS } from "@ns";
import {
  AccessAcquisitionEngine,
  type AccessObservationSource,
  type AccessPurchaseGateway,
} from "../progression/access-acquisition-engine";
import { planAccessPrograms, type AccessProgramObservation } from "../progression/access-program";
import { accessObservation, assertEqual } from "./access-test-fixtures";

type TestCase = Readonly<{ name: string; run: () => void }>;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "purchase succeeds", run: testSuccess },
    { name: "TOR purchase succeeds", run: testTorSuccess },
    { name: "item acquired before mutation", run: testAlreadyOwned },
    { name: "price changed", run: testPriceChanged },
    { name: "money changed", run: testMoneyChanged },
    { name: "stale plan", run: testStale },
    { name: "purchase refused", run: testRefused },
    { name: "capability unavailable", run: testUnavailable },
    { name: "reported success inconsistent", run: testInconsistent },
    { name: "one call maximum", run: testOneCall },
  ];
  let failures = 0;
  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] access-acquisition-engine: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] access-acquisition-engine: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (failures > 0) throw new Error(`${failures} access engine test(s) failed.`);
  ns.tprint(`[TEST] access-acquisition-engine: ${tests.length}/${tests.length} PASS.`);
}

function testSuccess(): void {
  const result = execute([
    accessObservation({ observedAt: 1_001, money: 2_000_000 }),
    accessObservation({ observedAt: 1_002, money: 1_500_000, ownedPrograms: ["BruteSSH.exe"] }),
  ]);
  assertEqual(result.status, "purchased", "Purchase should succeed.");
  assertEqual(result.actualSpend, 500_000, "Actual spend must be observed.");
  assertEqual(result.verifiedOwned, true, "Ownership must be verified.");
}

function testTorSuccess(): void {
  const initial = accessObservation({ observedAt: 1_000, torOwned: false, torStatus: "absent", money: 1_000_000 });
  const plan = planAccessPrograms(initial, 250_000).acquisition;
  if (!plan) throw new Error("TOR test plan was not created.");
  const observations = [
    accessObservation({ observedAt: 1_001, torOwned: false, torStatus: "absent", money: 1_000_000 }),
    accessObservation({ observedAt: 1_002, torOwned: true, torStatus: "present", money: 800_000 }),
  ];
  let index = 0;
  const calls: string[] = [];
  const result = new AccessAcquisitionEngine(
    { getServerMoneyAvailable: () => 800_000 } as unknown as NS,
    { observe: () => observations[Math.min(index++, observations.length - 1)] },
    { purchaseTor: () => { calls.push("TOR"); return true; }, purchaseProgram: () => false }
  ).execute(plan, { maximumPlanAgeMs: 5_000, now: 1_001 });
  assertEqual(result.status, "purchased", "TOR ownership must be verified.");
  assertEqual(calls.join(","), "TOR", "Exact TOR gateway must be called once.");
}

function testAlreadyOwned(): void {
  const calls: string[] = [];
  const result = execute([accessObservation({ observedAt: 1_001, ownedPrograms: ["BruteSSH.exe"] })], true, 1_001, calls);
  assertEqual(result.validation.status, "already-owned", "Concurrent acquisition must invalidate the plan.");
  assertEqual(calls.length, 0, "Mutation must not occur.");
}

function testPriceChanged(): void {
  const changed = withProgramPrice(accessObservation({ observedAt: 1_001 }), "BruteSSH.exe", 600_000);
  const result = execute([changed]);
  assertEqual(result.validation.status, "price-changed", "Changed price must invalidate exact plan.");
  assertEqual(result.purchaseAttempted, false, "No purchase after price drift.");
}

function testMoneyChanged(): void {
  const result = execute([accessObservation({ observedAt: 1_001, money: 700_000 })]);
  assertEqual(result.validation.status, "insufficient-funds", "Reserve must be revalidated against current money.");
}

function testStale(): void {
  const result = execute([accessObservation({ observedAt: 10_000 })], true, 10_000);
  assertEqual(result.validation.status, "stale", "Old plan must not execute.");
}

function testRefused(): void {
  const result = execute([
    accessObservation({ observedAt: 1_001 }),
    accessObservation({ observedAt: 1_002 }),
  ], false);
  assertEqual(result.status, "purchase-refused", "False gateway result must remain distinct.");
}

function testUnavailable(): void {
  const result = execute([accessObservation({
    observedAt: 1_001,
    status: "unavailable",
    singularityAvailable: false,
    purchaseProgramAvailable: false,
  })]);
  assertEqual(result.status, "capability-unavailable", "Unavailable capability must be explicit.");
}

function testInconsistent(): void {
  const result = execute([
    accessObservation({ observedAt: 1_001 }),
    accessObservation({ observedAt: 1_002, money: 500_000_000 }),
  ]);
  assertEqual(result.status, "verification-failed", "Reported success without ownership must fail verification.");
}

function testOneCall(): void {
  const calls: string[] = [];
  execute([
    accessObservation({ observedAt: 1_001 }),
    accessObservation({ observedAt: 1_002 }),
  ], false, 1_001, calls);
  assertEqual(calls.length, 1, "One execution may call exactly one purchase API once.");
}

function execute(
  observations: readonly AccessProgramObservation[],
  gatewayResult = true,
  now = 1_001,
  calls: string[] = []
) {
  const initial = accessObservation({ observedAt: 1_000 });
  const plan = planAccessPrograms(initial, 250_000).acquisition;
  if (!plan) throw new Error("Test plan was not created.");
  let index = 0;
  const repository: AccessObservationSource = {
    observe: () => observations[Math.min(index++, observations.length - 1)],
  };
  const gateway: AccessPurchaseGateway = {
    purchaseTor: () => { calls.push("TOR"); return gatewayResult; },
    purchaseProgram: (program) => { calls.push(program); return gatewayResult; },
  };
  const fakeNs = { getServerMoneyAvailable: () => observations[Math.min(index, observations.length - 1)]?.money ?? 0 } as unknown as NS;
  return new AccessAcquisitionEngine(fakeNs, repository, gateway).execute(plan, {
    maximumPlanAgeMs: 5_000,
    now,
  });
}

function withProgramPrice(
  observation: AccessProgramObservation,
  name: string,
  price: number
): AccessProgramObservation {
  return Object.freeze({
    ...observation,
    programs: Object.freeze(observation.programs.map((program) => program.name === name
      ? Object.freeze({ ...program, price })
      : program)),
  });
}
