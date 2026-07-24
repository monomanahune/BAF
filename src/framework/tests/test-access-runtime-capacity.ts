import type { NS } from "@ns";
import { AccessRuntimeCapacityManager } from "../managers/access-runtime-capacity-manager";
import {
  planAccessRuntimeCapacity,
  type AccessRuntimeCapacityObservation,
  type AccessRuntimeCapacityPolicy,
} from "../progression/access-runtime-capacity";
import { assert, assertEqual } from "./access-test-fixtures";

const POLICY: AccessRuntimeCapacityPolicy = Object.freeze({
  automaticPurchaseEnabled: true,
  financialReserve: 250_000,
  maximumPurchaseCost: null,
  hostnamePrefix: "baf-access",
});

export async function main(ns: NS): Promise<void> {
  testExactFitPlanning();
  testBudgetWaitingAndReserve();
  testExistingCapacity();
  testDisabledAndBlockedPolicies();
  testDeterministicImmutablePlan();
  testSuccessfulVerifiedPurchase();
  testAcquiredCapacityPreventsRepeat();
  testPriceChangeMakesPlanStale();
  testFailureHasOneAttemptAndCooldown();
  ns.tprint("[TEST] access-runtime-capacity: 9/9 PASS.");
}

function testExactFitPlanning(): void {
  const plan = planAccessRuntimeCapacity(observation(), POLICY);
  assertEqual(plan.status, "purchase-planned", "An affordable exact-fit server must be planned.");
  assertEqual(plan.requiredRam, 84.55, "Observed runtime RAM must remain explicit.");
  assertEqual(plan.targetRam, 128, "84.55GB must select the smallest valid 128GB server.");
  assertEqual(plan.cost, 7_040_000, "Observed 128GB purchase price must remain explicit.");
  assertEqual(plan.infrastructurePlan?.steps.length, 1, "Capacity prerequisite may plan exactly one action.");
  assertEqual(plan.infrastructurePlan?.steps[0]?.type, "buy", "Capacity prerequisite must be a server buy.");
}

function testBudgetWaitingAndReserve(): void {
  const plan = planAccessRuntimeCapacity(observation({ money: 3_000_000 }), POLICY);
  assertEqual(plan.status, "waiting-budget", "3M must wait for a 7.04M purchase plus reserve.");
  assertEqual(plan.spendableMoney, 2_750_000, "250k reserve must be excluded from spendable money.");
  assert(plan.reason.includes("7290000"), "Waiting diagnostic must expose price plus reserve.");
}

function testExistingCapacity(): void {
  const plan = planAccessRuntimeCapacity(observation({
    hosts: Object.freeze([{ hostname: "pserv", maxRam: 128, freeRam: 100 }]),
  }), POLICY);
  assertEqual(plan.status, "capacity-available", "Existing free capacity must prevent a purchase.");
  assertEqual(plan.infrastructurePlan, null, "Available capacity must have no mutation plan.");
  const running = planAccessRuntimeCapacity(observation({
    runningHost: "capacity",
    hosts: Object.freeze([{ hostname: "capacity", maxRam: 128, freeRam: 0 }]),
  }), POLICY);
  assertEqual(running.status, "capacity-available", "A running access runtime must stop the capacity prerequisite even when its host has no remaining free slice.");
}

function testDisabledAndBlockedPolicies(): void {
  const disabled = planAccessRuntimeCapacity(observation(), { ...POLICY, automaticPurchaseEnabled: false });
  assertEqual(disabled.status, "disabled", "Configuration must disable automatic capacity purchases.");
  const full = planAccessRuntimeCapacity(observation({ purchasedServers: Object.freeze(["pserv"]), serverLimit: 1 }), POLICY);
  assertEqual(full.status, "blocked", "A full server limit must block without replacement or deletion.");
}

function testDeterministicImmutablePlan(): void {
  const left = planAccessRuntimeCapacity(observation(), POLICY);
  const right = planAccessRuntimeCapacity(observation(), POLICY);
  assertEqual(JSON.stringify(left), JSON.stringify(right), "Identical observations must produce identical plans.");
  assert(Object.isFrozen(left), "Capacity plan must be immutable.");
  assert(Object.isFrozen(left.infrastructurePlan), "Infrastructure handoff plan must be immutable.");
  assert(Object.isFrozen(left.infrastructurePlan?.steps), "Infrastructure action list must be immutable.");
}

function testSuccessfulVerifiedPurchase(): void {
  const game = fakeCapacityGame();
  const result = game.manager.runCycle();
  assertEqual(result.status, "acquired", "Affordable purchase must complete and verify.");
  assertEqual(result.purchaseAttempts, 1, "Only one purchase may be attempted in a cycle.");
  assertEqual(game.purchaseCalls.length, 1, "Executor must receive exactly one buy call.");
  assertEqual(result.acquiredHostname, "baf-access-01", "Exact planned hostname must be verified.");
  assertEqual(result.acquiredRam, 128, "Exact planned RAM must be verified.");
  assertEqual(game.money(), 960_000, "Observed 7.04M price must be deducted once.");
}

function testAcquiredCapacityPreventsRepeat(): void {
  const game = fakeCapacityGame();
  const first = game.manager.runCycle();
  const second = game.manager.runCycle();
  assertEqual(first.status, "acquired", "First exact purchase must succeed.");
  assertEqual(second.status, "capacity-available", "Verified capacity must be observed on the following full cycle.");
  assertEqual(game.purchaseCalls.length, 1, "Available capacity must prevent a repeated purchase.");
}

function testPriceChangeMakesPlanStale(): void {
  const game = fakeCapacityGame({ changePriceAfterFirstObservation: true });
  const result = game.manager.runCycle();
  assertEqual(result.status, "plan-stale", "A changed price must invalidate the immutable plan.");
  assertEqual(result.validationStatus, "stale", "Stale validation must be explicit.");
  assertEqual(game.purchaseCalls.length, 0, "Stale plan must never reach mutation.");
}

function testFailureHasOneAttemptAndCooldown(): void {
  const game = fakeCapacityGame({ purchaseSucceeds: false });
  const first = game.manager.runCycle();
  const second = game.manager.runCycle();
  assertEqual(first.status, "purchase-failed", "Purchase refusal must be non-fatal and explicit.");
  assertEqual(first.purchaseAttempts, 1, "Failure cycle must report one attempted purchase.");
  assertEqual(second.status, "cooldown-active", "Next complete cycle must respect cooldown.");
  assertEqual(game.purchaseCalls.length, 1, "Cooldown must prevent a hidden retry.");
}

function observation(overrides: Partial<AccessRuntimeCapacityObservation> = {}): AccessRuntimeCapacityObservation {
  return Object.freeze({
    status: "complete",
    observedAt: 1_000,
    script: "access-runtime.js",
    scriptExists: true,
    requiredRam: 84.55,
    targetRam: 128,
    targetCost: 7_040_000,
    money: 8_000_000,
    hosts: Object.freeze([{ hostname: "home", maxRam: 32, freeRam: 0 }]),
    runningHost: null,
    purchasedServers: Object.freeze([]),
    purchasedServerRam: 0,
    serverLimit: 25,
    maximumPurchasedServerRam: 1_048_576,
    errors: Object.freeze([]),
    ...overrides,
  });
}

function fakeCapacityGame(options: {
  readonly changePriceAfterFirstObservation?: boolean;
  readonly purchaseSucceeds?: boolean;
} = {}): {
  readonly manager: AccessRuntimeCapacityManager;
  readonly purchaseCalls: string[];
  readonly money: () => number;
} {
  let money = 8_000_000;
  let observationCount = 0;
  const servers: Record<string, number> = { home: 32, alpha: 16 };
  const purchased: string[] = [];
  const purchaseCalls: string[] = [];
  const ns = {
    fileExists: (file: string) => file === "access-runtime.js",
    getScriptRam: () => { observationCount++; return 84.55; },
    getServerMoneyAvailable: () => money,
    scan: (host: string) => host === "home" ? ["alpha", ...purchased] : ["home"],
    hasRootAccess: () => true,
    getServerMaxRam: (host: string) => servers[host] ?? 0,
    getServerUsedRam: (host: string) => host === "home" ? 32 : 0,
    ps: () => [],
    serverExists: (host: string) => host in servers,
    killall: () => true,
    cloud: {
      getServerNames: () => [...purchased],
      getServerLimit: () => 25,
      getRamLimit: () => 1_048_576,
      getServerCost: (ram: number) => ram * (options.changePriceAfterFirstObservation && observationCount > 1 ? 56_000 : 55_000),
      getServerUpgradeCost: () => -1,
      upgradeServer: () => false,
      purchaseServer: (hostname: string, ram: number) => {
        purchaseCalls.push(hostname);
        if (options.purchaseSucceeds === false) return "";
        const cost = ram * 55_000;
        if (money - cost < 0) return "";
        purchased.push(hostname);
        servers[hostname] = ram;
        money -= cost;
        return hostname;
      },
    },
  } as unknown as NS;
  const manager = new AccessRuntimeCapacityManager(ns, "access-runtime.js", 32, {
    ...POLICY,
    observationIntervalMs: 30_000,
    attemptCooldownMs: 60_000,
    maximumPlanAgeMs: 5_000,
  }, undefined, undefined, () => 1_000);
  return { manager, purchaseCalls, money: () => money };
}
