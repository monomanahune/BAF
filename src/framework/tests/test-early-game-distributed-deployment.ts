import type { NS } from "@ns";
import { buildEarlyGameDeploymentPlan } from "../early-game/early-game-distributed-deployment";
import {
  createDefaultEarlyGameRuntimeProfiles,
  type EarlyGameCapabilityObservation,
  type EarlyGameManagedProcess,
} from "../early-game/early-game-runtime-model";
import type { EarlyGameTargetResult } from "../early-game/early-game-runtime-model";

type TestCase = Readonly<{ name: string; run: () => void }>;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "all eligible rooted hosts allocated", run: testAllHosts },
    { name: "home reserve preserved", run: testHomeReserve },
    { name: "host without possible thread skipped", run: testSkippedHost },
    { name: "worker already active kept", run: testWorkerKept },
    { name: "stale worker replaced", run: testStaleWorker },
    { name: "host order deterministic", run: testDeterminism },
  ];
  let failures = 0;
  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] early-game-distributed-deployment: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] early-game-distributed-deployment: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (failures > 0) throw new Error(`${failures} early-game deployment test(s) failed.`);
  ns.tprint(`[TEST] early-game-distributed-deployment: ${tests.length}/${tests.length} PASS.`);
}

function testAllHosts(): void {
  const deploymentPlan = plan();
  assertEqual(deploymentPlan.eligibleHosts.map((host) => host.host).join(","), "alpha,beta,home", "Expected deterministic eligible hosts.");
  assertEqual(deploymentPlan.totalThreads, 8, "Expected all host threads after preserving the Home reserve.");
}

function testHomeReserve(): void {
  const home = plan().eligibleHosts.find((host) => host.host === "home");
  assertEqual(home?.availableRam, 4, "Expected home reserve preserved.");
}

function testSkippedHost(): void {
  assert(plan().skippedHosts.some((host) => host.host === "tiny"), "Expected tiny host skipped.");
}

function testWorkerKept(): void {
  const marker = "--baf-early-game-managed";
  const process: EarlyGameManagedProcess = {
    host: "alpha",
    pid: 10,
    filename: "farm-xp.js",
    threads: 4,
    args: ["n00dles", marker, "xp"],
    target: "n00dles",
    marker,
  };
  const result = createPlan([process]);
  assertEqual(result.processesKept.length, 1, "Expected process kept.");
  assertEqual(result.launchesRequired.some((launch) => launch.host === "alpha"), false, "No duplicate launch.");
}

function testStaleWorker(): void {
  const marker = "--baf-early-game-managed";
  const process: EarlyGameManagedProcess = {
    host: "alpha",
    pid: 10,
    filename: "farm-xp.js",
    threads: 1,
    args: ["foodnstuff", marker, "xp"],
    target: "foodnstuff",
    marker,
  };
  const result = createPlan([process]);
  assertEqual(result.processesToStop.length, 1, "Expected stale stop.");
  assert(result.launchesRequired.some((launch) => launch.host === "alpha"), "Expected replacement launch.");
}

function testDeterminism(): void {
  const first = plan();
  const second = buildEarlyGameDeploymentPlan(
    observation([], true),
    createDefaultEarlyGameRuntimeProfiles(4)[1],
    target(),
    { managedMarker: "--baf-early-game-managed", dryRun: true }
  );
  assertEqual(first.fingerprint, second.fingerprint, "Expected stable fingerprint.");
}

function plan(processes: readonly EarlyGameManagedProcess[] = []) {
  return createPlan(processes);
}

function createPlan(processes: readonly EarlyGameManagedProcess[] = []) {
  return buildEarlyGameDeploymentPlan(
    observation(processes),
    createDefaultEarlyGameRuntimeProfiles(4)[1],
    target(),
    { managedMarker: "--baf-early-game-managed", dryRun: true }
  );
}

function observation(
  processes: readonly EarlyGameManagedProcess[] = [],
  reverse = false
): EarlyGameCapabilityObservation {
  const servers = [
    server("home", 8, 0),
    server("alpha", 8, 0),
    server("beta", 4, 0),
    server("tiny", 1, 0),
  ];
  if (reverse) servers.reverse();
  return {
    id: "obs",
    observedAt: 1,
    homeMaxRam: 8,
    homeUsedRam: 0,
    homeFreeRam: 8,
    homeReserve: 4,
    discoveredServers: servers.map((item) => item.hostname),
    servers,
    rootedServers: servers.map((item) => item.hostname),
    rootableServers: [],
    totalRootedRam: 21,
    rootedFreeRam: 21,
    externalRootedRam: 13,
    externalFreeRam: 13,
    availablePortPrograms: [],
    hackingLevel: 1,
    hackableServers: ["n00dles"],
    managedProcesses: processes,
    deployedScripts: [
      { host: "home", script: "farm-xp.js" },
      { host: "alpha", script: "farm-xp.js" },
      { host: "beta", script: "farm-xp.js" },
      { host: "tiny", script: "farm-xp.js" },
    ],
    currentTarget: null,
    scriptRam: [{ script: "farm-xp.js", ram: 2, available: true }],
    normalRuntimeAvailable: false,
    warnings: [],
    errors: [],
  };
}

function server(hostname: string, maxRam: number, usedRam: number) {
  return {
    hostname,
    maxRam,
    usedRam,
    freeRam: maxRam - usedRam,
    rooted: true,
    rootable: false,
    requiredPorts: 0,
    requiredHackingLevel: 1,
    maxMoney: hostname === "home" ? 0 : 1,
    hackable: hostname !== "home",
    workerScriptsPresent: ["farm-xp.js"],
  };
}

function target(): EarlyGameTargetResult {
  return {
    mode: "xp",
    currentTarget: null,
    selectedTarget: "n00dles",
    bestTarget: "n00dles",
    keptCurrentTarget: false,
    improvementRatio: null,
    candidates: [],
    exclusions: [],
    warnings: [],
    errors: [],
    explanation: "fixture",
  };
}

function assert(value: boolean, message: string): void {
  if (!value) throw new Error(message);
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
}
