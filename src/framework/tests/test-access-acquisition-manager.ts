import type { NS } from "@ns";
import { AccessAcquisitionManager } from "../managers/access-acquisition-manager";
import { allocateRuntimeRam } from "../managers/runtime-manager";
import type { RootExpansionResult } from "../engines/root-engine";
import type { AccessAcquisitionResult } from "../progression/access-acquisition-engine";
import type { AccessAcquisitionConfiguration } from "../progression/functional-recovery-config";
import { accessObservation, assert, assertEqual, TEST_PROGRAM_PRICES } from "./access-test-fixtures";

type TestCase = Readonly<{ name: string; run: () => void }>;

const CONFIGURATION: AccessAcquisitionConfiguration = Object.freeze({
  automaticPurchaseEnabled: true,
  financialReserve: 250_000,
  observationIntervalMs: 30_000,
  attemptCooldownMs: 60_000,
  maximumPlanAgeMs: 5_000,
  maximumPurchaseCost: null,
});

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "purchase roots one and refreshes runtime", run: testRootAndRefresh },
    { name: "purchase roots multiple servers", run: testMultipleRoots },
    { name: "budget waiting preserves tactical work", run: testBudgetWaiting },
    { name: "purchase failure preserves tactical work", run: testPurchaseFailure },
    { name: "cooldown observes without second attempt", run: testCooldown },
    { name: "Home reserve remains preserved", run: testHomeReserve },
    { name: "purchase manager launches no worker", run: testNoDirectWorker },
    { name: "post-root observation must be complete", run: testPostRootObservationRequired },
  ];
  let failures = 0;
  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] access-acquisition-manager: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] access-acquisition-manager: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (failures > 0) throw new Error(`${failures} access manager test(s) failed.`);
  ns.tprint(`[TEST] access-acquisition-manager: ${tests.length}/${tests.length} PASS.`);
}

function testRootAndRefresh(): void {
  const game = fakeGame([server("alpha", 1, 16)]);
  const result = game.manager.runCycle();
  assertEqual(result.status, "acquired", "Expected successful cycle.");
  assertEqual(result.newRootedHostCount, 1, "Expected alpha root.");
  assertEqual(result.observationAfterRoot?.servers.find((entry) => entry.hostname === "alpha")?.rooted, true, "Post-root observation must refresh alpha.");
  const allocation = allocateRuntimeRam(game.ns, {
    moneyRatio: 1,
    xpRatio: 0,
    shareRatio: 0,
    homeReservedRam: 32,
  }, ["farm.js"]);
  assert(allocation.money.budget.slices.some((slice) => slice.host === "alpha"), "Next distributed allocation must include newly rooted alpha.");
}

function testMultipleRoots(): void {
  const game = fakeGame([server("alpha", 1, 16), server("beta", 1, 32)]);
  const result = game.manager.runCycle();
  assertEqual(result.newRootedHostCount, 2, "One acquisition must let RootEngine process all newly rootable hosts.");
  assertEqual(result.newUsableRam, 48, "Root result must expose aggregate usable RAM.");
}

function testBudgetWaiting(): void {
  const game = fakeGame([server("alpha", 1, 16)], { money: 600_000 });
  const before = JSON.stringify(game.ns.ps("home"));
  const result = game.manager.runCycle();
  assertEqual(result.status, "waiting", "Insufficient spendable money must wait.");
  assertEqual(game.purchaseCalls.length, 0, "Waiting must not call purchase APIs.");
  assertEqual(JSON.stringify(game.ns.ps("home")), before, "Tactical process must continue unchanged.");
}

function testPurchaseFailure(): void {
  const game = fakeGame([server("alpha", 1, 16)], { purchaseSuccess: false });
  const before = JSON.stringify(game.ns.ps("home"));
  const result = game.manager.runCycle();
  assertEqual(result.status, "acquisition-failed", "Refusal must be non-fatal cycle output.");
  assertEqual(JSON.stringify(game.ns.ps("home")), before, "Tactical process must survive purchase failure.");
}

function testCooldown(): void {
  const game = fakeGame([server("alpha", 1, 16)], { purchaseSuccess: false });
  const first = game.manager.runCycle();
  const observationsAfterFirst = game.observationCalls();
  const second = game.manager.runCycle();
  assertEqual(first.purchaseAttempts, 1, "First cycle should attempt once.");
  assertEqual(second.status, "cooldown-active", "Second cycle must apply explicit cooldown.");
  assertEqual(game.purchaseCalls.length, 1, "Cooldown cycle must not attempt again.");
  assert(game.observationCalls() > observationsAfterFirst, "Cooldown must be decided only after a new complete observation.");
}

function testHomeReserve(): void {
  const game = fakeGame([server("alpha", 1, 16)]);
  const allocation = allocateRuntimeRam(game.ns, {
    moneyRatio: 1,
    xpRatio: 0,
    shareRatio: 0,
    homeReservedRam: 32,
  }, []);
  assertEqual(allocation.money.budget.slices.some((slice) => slice.host === "home"), false, "32GB Home must remain fully reserved.");
}

function testNoDirectWorker(): void {
  const game = fakeGame([server("alpha", 1, 16)]);
  game.manager.runCycle();
  assertEqual(game.execCalls.length, 0, "Access acquisition must not launch tactical workers.");
}

function testPostRootObservationRequired(): void {
  const initial = accessObservation({ observedAt: 1_000 });
  const partial = accessObservation({
    observedAt: 1_003,
    status: "partial",
    warnings: Object.freeze(["one post-root fact unavailable"]),
  });
  let observations = 0;
  const acquisition: AccessAcquisitionResult = Object.freeze({
    planId: "plan",
    status: "purchased",
    validation: Object.freeze({
      planId: "plan",
      status: "valid",
      valid: true,
      validatedAt: 1_001,
      observedCost: 500_000,
      availableMoney: 2_000_000,
      reserve: 250_000,
      explanation: "valid",
    }),
    item: "BruteSSH.exe",
    purchaseAttempted: true,
    purchaseReportedSuccess: true,
    verifiedOwned: true,
    actualSpend: 500_000,
    moneyBefore: 2_000_000,
    moneyAfter: 1_500_000,
    observationAfter: initial,
    explanation: "purchased",
  });
  const root: RootExpansionResult = Object.freeze({
    observedServers: 2,
    availablePortOpeners: Object.freeze(["BruteSSH.exe"]),
    attemptedServers: Object.freeze(["alpha"]),
    rootedServers: Object.freeze([Object.freeze({
      hostname: "alpha",
      maxRam: 16,
      freeRam: 16,
      requiredPorts: 1,
    })]),
    skippedServers: Object.freeze([]),
    failures: Object.freeze([]),
    newRootedHostCount: 1,
    newUsableRam: 16,
    explanation: "rooted",
  });
  const manager = new AccessAcquisitionManager(
    {} as NS,
    CONFIGURATION,
    { observe: () => observations++ === 0 ? initial : partial },
    { execute: () => acquisition },
    () => root,
    () => 1_000 + observations
  );
  const result = manager.runCycle();
  assertEqual(result.status, "root-partial", "Incomplete post-root observation must not report acquired.");
  assert(result.errors.some((error) => error.includes("complete observation")), "Missing complete evidence must be traceable.");
}

interface ServerFixture {
  readonly hostname: string;
  readonly ports: number;
  readonly ram: number;
}

function server(hostname: string, ports: number, ram: number): ServerFixture {
  return Object.freeze({ hostname, ports, ram });
}

function fakeGame(
  servers: readonly ServerFixture[],
  options: { readonly money?: number; readonly purchaseSuccess?: boolean } = {}
): {
  readonly ns: NS;
  readonly manager: AccessAcquisitionManager;
  readonly purchaseCalls: string[];
  readonly execCalls: string[];
  readonly observationCalls: () => number;
} {
  let money = options.money ?? 2_000_000;
  const rooted = new Set<string>(["home", "darkweb"]);
  const owned = new Set<string>();
  const purchaseCalls: string[] = [];
  const execCalls: string[] = [];
  let observationCalls = 0;
  let now = 1_000;
  const processes = [{ filename: "farm.js", threads: 1, args: ["n00dles"], pid: 10 }];
  const ns = {
    hasTorRouter: () => true,
    scan: (host: string) => {
      if (host === "home") return ["darkweb", ...servers.map((entry) => entry.hostname)];
      return ["home"];
    },
    getServerMoneyAvailable: () => { observationCalls++; return money; },
    fileExists: (file: string) => owned.has(file) || ["farm.js", "farm-xp.js"].includes(file),
    getServerMaxRam: (host: string) => host === "home" ? 32 : servers.find((entry) => entry.hostname === host)?.ram ?? 0,
    getServerUsedRam: (host: string) => host === "home" ? 2 : 0,
    hasRootAccess: (host: string) => rooted.has(host),
    getServerNumPortsRequired: (host: string) => servers.find((entry) => entry.hostname === host)?.ports ?? 0,
    getResetInfo: () => ({ currentNode: 2, ownedSF: new Map([[4, 3]]) }),
    singularity: {
      purchaseTor: () => { purchaseCalls.push("TOR"); return false; },
      purchaseProgram: (program: string) => {
        purchaseCalls.push(program);
        if (options.purchaseSuccess === false) return false;
        owned.add(program);
        money -= TEST_PROGRAM_PRICES[program as keyof typeof TEST_PROGRAM_PRICES];
        return true;
      },
      getDarkwebPrograms: () => Object.keys(TEST_PROGRAM_PRICES),
      getDarkwebProgramCost: (program: string) => owned.has(program) ? 0 : TEST_PROGRAM_PRICES[program as keyof typeof TEST_PROGRAM_PRICES],
    },
    brutessh: () => undefined,
    ftpcrack: () => undefined,
    relaysmtp: () => undefined,
    httpworm: () => undefined,
    sqlinject: () => undefined,
    nuke: (host: string) => rooted.add(host),
    tprint: () => undefined,
    ps: (host: string) => host === "home" ? processes : [],
    getScriptRam: () => 2,
    exec: (script: string) => { execCalls.push(script); return 1; },
  } as unknown as NS;
  const manager = new AccessAcquisitionManager(ns, CONFIGURATION, undefined, undefined, undefined, () => now++);
  return { ns, manager, purchaseCalls, execCalls, observationCalls: () => observationCalls };
}
