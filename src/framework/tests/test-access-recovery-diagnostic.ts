import type { NS } from "@ns";
import {
  resolveAccessRecoveryDiagnostic,
  type AccessRecoveryDiagnosticInput,
} from "../progression/access-recovery-diagnostic";
import type {
  AccessRecoveryEvidenceEntry,
  AccessRecoveryEvidenceSnapshot,
  AccessRecoveryRuntimeSnapshot,
} from "../progression/access-recovery-evidence";
import {
  planAccessRuntimeCapacity,
  type AccessRuntimeCapacityObservation,
} from "../progression/access-runtime-capacity";
import { ACCESS_PROGRAMS, planAccessPrograms } from "../progression/access-program";
import { accessObservation, assert, assertEqual } from "./access-test-fixtures";

type TestCase = Readonly<{ name: string; run: () => void }>;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "TOR plan is explicit", run: testTorRequired },
    { name: "budget waiting", run: testWaitingMoney },
    { name: "runtime capacity waiting", run: testWaitingRuntimeCapacity },
    { name: "partial observation unavailable", run: testPartialObservation },
    { name: "stale validation", run: testStale },
    { name: "validation failure", run: testValidationFailure },
    { name: "successful root evidence candidate", run: testLiveEvidenceCandidate },
    { name: "root without capacity gain remains incomplete", run: testNoCapacityGain },
    { name: "eligible host deferral is explained", run: testDeferredAllocation },
    { name: "nothing useful abstains", run: testNothingUseful },
  ];
  let failures = 0;
  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] access-recovery-diagnostic: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] access-recovery-diagnostic: ${test.name} | ${message(error)}`);
    }
  }
  if (failures > 0) throw new Error(`${failures} access recovery diagnostic test(s) failed.`);
  ns.tprint(`[TEST] access-recovery-diagnostic: ${tests.length}/${tests.length} PASS.`);
}

function testTorRequired(): void {
  const result = diagnostic({
    observation: accessObservation({
      torOwned: false,
      torStatus: "absent",
      money: 1_000_000,
    }),
  });
  assertEqual(result.status, "TOR_REQUIRED", "Affordable missing TOR must remain explicit.");
  assertEqual(result.liveValidationState, "READY_TO_OBSERVE", "A supervised useful TOR plan is ready to observe.");
}

function testWaitingMoney(): void {
  const result = diagnostic({
    observation: accessObservation({ money: 600_000 }),
  });
  assertEqual(result.status, "WAITING_FOR_MONEY", "Insufficient spendable money must be explicit.");
  assert(result.blockingReason.includes("reserve"), "Budget blocker must explain the preserved reserve.");
}

function testWaitingRuntimeCapacity(): void {
  const result = diagnostic({
    accessRuntimeHost: null,
    capacityObservation: capacityObservation({
      runningHost: null,
      hosts: Object.freeze([{ hostname: "home", maxRam: 32, freeRam: 0 }]),
      purchasedServers: Object.freeze([]),
      purchasedServerRam: 0,
    }),
  });
  assertEqual(result.status, "WAITING_FOR_RUNTIME_CAPACITY", "Missing monolithic runtime host must be distinct.");
  assert(result.blockingReason.includes("server"), "Capacity blocker must expose the exact capacity plan.");
}

function testPartialObservation(): void {
  const result = diagnostic({
    observation: accessObservation({
      status: "partial",
      warnings: Object.freeze(["price unavailable"]),
    }),
  });
  assertEqual(result.status, "OBSERVATION_UNAVAILABLE", "Partial access facts must not become a safe operator plan.");
}

function testStale(): void {
  const result = diagnostic({ entries: [accessEntry({ validationStatus: "stale" })] });
  assertEqual(result.status, "PLAN_STALE", "Stale immediate validation must remain visible.");
}

function testValidationFailure(): void {
  const result = diagnostic({
    entries: [accessEntry({
      validationStatus: "price-changed",
      purchaseStatus: "validation-failed",
    })],
  });
  assertEqual(result.status, "VALIDATION_FAILED", "Failed exact validation must remain visible.");
}

function testLiveEvidenceCandidate(): void {
  const before = runtimeSnapshot({
    rootedHostCount: 1,
    usableHostCount: 1,
    usableRam: 32,
    hosts: Object.freeze([runtimeHost("home", 32, 0)]),
  });
  const after = runtimeSnapshot({
    rootedHostCount: 2,
    usableHostCount: 2,
    usableRam: 48,
    hosts: Object.freeze([runtimeHost("home", 32, 0), runtimeHost("alpha", 16, 0)]),
  });
  const current = runtimeSnapshot({
    rootedHostCount: 2,
    usableHostCount: 2,
    usableRam: 48,
    activeTacticalHostCount: 1,
    activeTacticalThreadCount: 8,
    activeTacticalHosts: Object.freeze(["alpha"]),
    hosts: Object.freeze([runtimeHost("home", 32, 0), runtimeHost("alpha", 16, 8)]),
  });
  const result = diagnostic({
    runtime: current,
    entries: [accessEntry({
      cycleStatus: "acquired",
      validationStatus: "valid",
      purchaseStatus: "purchased",
      purchaseAttempted: true,
      ownershipVerified: true,
      rootStatus: "complete",
      newRootedHosts: Object.freeze(["alpha"]),
    }, before, after)],
  });
  assertEqual(result.status, "LIVE_VALIDATION_READY", "Complete technical journey must become an evidence candidate.");
  assertEqual(result.liveValidationState, "EVIDENCE_CANDIDATE_OPERATOR_REVIEW_REQUIRED", "Manual-intervention review must still be required.");
  assertEqual(result.liveValidationAcquired, false, "A diagnostic must never self-certify the live gate.");
  assertEqual(result.hostIntegration[0]?.status, "active", "New host must be observed with tactical work.");
}

function testNoCapacityGain(): void {
  const snapshot = runtimeSnapshot();
  const result = diagnostic({
    runtime: snapshot,
    entries: [accessEntry({
      cycleStatus: "acquired",
      validationStatus: "valid",
      purchaseStatus: "purchased",
      purchaseAttempted: true,
      ownershipVerified: true,
      rootStatus: "complete",
      newRootedHosts: Object.freeze(["alpha"]),
    }, snapshot, snapshot)],
  });
  assertEqual(result.status, "ROOT_EXPANSION_COMPLETE", "Root completion remains factual even without demonstrated capacity gain.");
  assertEqual(result.liveValidationState, "READY_TO_OBSERVE", "Incomplete capacity evidence must not become a live PASS candidate.");
}

function testDeferredAllocation(): void {
  const before = runtimeSnapshot({ usableHostCount: 1, usableRam: 32 });
  const after = runtimeSnapshot({ usableHostCount: 2, usableRam: 48 });
  const current = runtimeSnapshot({
    usableHostCount: 2,
    usableRam: 48,
    activeTacticalHostCount: 1,
    activeTacticalThreadCount: 4,
    hosts: Object.freeze([runtimeHost("home", 32, 4), runtimeHost("alpha", 16, 0)]),
  });
  const result = diagnostic({
    runtime: current,
    entries: [accessEntry({
      cycleStatus: "acquired",
      validationStatus: "valid",
      purchaseStatus: "purchased",
      purchaseAttempted: true,
      ownershipVerified: true,
      rootStatus: "complete",
      newRootedHosts: Object.freeze(["alpha"]),
    }, before, after)],
  });
  assertEqual(result.hostIntegration[0]?.status, "eligible-deferred", "Eligible unused host must not be reported as a false root failure.");
  assert(result.hostIntegration[0]?.reason.includes("next tactical cycle"), "Deferral reason must be explicit.");
}

function testNothingUseful(): void {
  const result = diagnostic({
    observation: accessObservation({ ownedPrograms: ACCESS_PROGRAMS }),
  });
  assertEqual(result.status, "NO_USEFUL_ACQUISITION", "Complete ownership must abstain explicitly.");
  assertEqual(result.liveValidationState, "NOT_READY", "Already-owned state alone cannot prove a live transition.");
}

function diagnostic(overrides: {
  readonly observation?: ReturnType<typeof accessObservation>;
  readonly capacityObservation?: AccessRuntimeCapacityObservation;
  readonly runtime?: AccessRecoveryRuntimeSnapshot;
  readonly entries?: readonly AccessRecoveryEvidenceEntry[];
  readonly accessRuntimeHost?: string | null;
}) {
  const observation = overrides.observation ?? accessObservation();
  const planning = planAccessPrograms(observation, 250_000);
  const acquisition = planning.acquisition;
  const capacity = overrides.capacityObservation ?? capacityObservation();
  const input: AccessRecoveryDiagnosticInput = {
    now: 1_100,
    implementationAvailable: true,
    automaticPurchaseEnabled: true,
    access: Object.freeze({
      observationStatus: observation.status,
      singularityAvailable: observation.singularityAvailable,
      plan: Object.freeze({
        id: acquisition?.id ?? null,
        status: planning.status,
        item: acquisition?.item.name ?? null,
        cost: acquisition?.cost ?? 0,
        availableMoney: planning.availableMoney,
        spendableMoney: planning.spendableMoney,
        reserve: planning.reserve,
        projectedNewlyRootableHosts: Object.freeze(
          acquisition?.newlyRootableServers.map((server) => server.hostname) ?? []
        ),
        projectedUsableRamGain: acquisition?.projectedUsableRamGain ?? 0,
        prerequisiteUsableRamGain: acquisition?.prerequisiteProjectedRamGain ?? 0,
        observedAt: planning.observedAt,
      }),
      explanation: planning.explanation,
      errors: Object.freeze([...observation.errors, ...planning.blockers]),
    }),
    capacityObservation: capacity,
    capacityPlan: planAccessRuntimeCapacity(capacity, {
      automaticPurchaseEnabled: true,
      financialReserve: 250_000,
      maximumPurchaseCost: null,
      hostnamePrefix: "baf-access",
    }),
    evidence: evidenceSnapshot(overrides.entries ?? []),
    runtime: overrides.runtime ?? runtimeSnapshot(),
    autopilotHost: "home",
    accessRuntimeHost: overrides.accessRuntimeHost === undefined ? "runtime" : overrides.accessRuntimeHost,
    capacityRuntimeHost: null,
    minimumTacticalWorkerRam: 1.75,
  };
  return resolveAccessRecoveryDiagnostic(input);
}

function accessEntry(
  overrides: Partial<Extract<AccessRecoveryEvidenceEntry["payload"], { kind: "access-cycle" }>> = {},
  before = runtimeSnapshot(),
  after = runtimeSnapshot()
): AccessRecoveryEvidenceEntry {
  const payload = Object.freeze({
    kind: "access-cycle" as const,
    cycleId: "cycle",
    cycleStatus: "acquisition-failed",
    observationStatus: "complete",
    singularityAvailable: true,
    torStatus: "present",
    ownedPrograms: Object.freeze([]),
    plan: Object.freeze({
      id: "plan",
      status: "planned",
      item: "BruteSSH.exe",
      cost: 500_000,
      availableMoney: 1_000_000,
      spendableMoney: 750_000,
      reserve: 250_000,
      projectedNewlyRootableHosts: Object.freeze(["alpha"]),
      projectedUsableRamGain: 16,
      prerequisiteUsableRamGain: 0,
      observedAt: 1_000,
    }),
    validationStatus: "not-attempted",
    validatedAt: null,
    purchaseStatus: "not-attempted",
    purchaseAttempted: false,
    ownershipVerified: false,
    rootStatus: "not-run",
    newRootedHosts: Object.freeze([]),
    errors: Object.freeze([]),
    ...overrides,
  });
  return Object.freeze({
    sequence: 1,
    firstObservedAt: 1_000,
    lastObservedAt: 1_000,
    repeatCount: 1,
    fingerprint: "test",
    payload,
    before,
    after,
  });
}

function evidenceSnapshot(entries: readonly AccessRecoveryEvidenceEntry[]): AccessRecoveryEvidenceSnapshot {
  return Object.freeze({
    version: 1,
    runId: "test",
    limit: 32,
    nextSequence: entries.length + 1,
    droppedCount: 0,
    entries: Object.freeze([...entries]),
    warnings: Object.freeze([]),
  });
}

function runtimeSnapshot(overrides: Partial<AccessRecoveryRuntimeSnapshot> = {}): AccessRecoveryRuntimeSnapshot {
  return Object.freeze({
    observedAt: 1_000,
    rootedHostCount: 1,
    usableHostCount: 1,
    usableRam: 32,
    freeRam: 16,
    activeTacticalHostCount: 0,
    activeTacticalThreadCount: 0,
    activeTacticalHosts: Object.freeze([]),
    homeReservedRam: 32,
    homeReservePreserved: true,
    hosts: Object.freeze([runtimeHost("home", 32, 0)]),
    errors: Object.freeze([]),
    ...overrides,
  });
}

function runtimeHost(hostname: string, maxRam: number, threads: number) {
  return Object.freeze({
    hostname,
    maxRam,
    usableRam: maxRam,
    freeRam: threads > 0 ? 0 : maxRam,
    activeTacticalThreads: threads,
    activeTacticalScripts: Object.freeze(threads > 0 ? ["farm-xp.js"] : []),
  });
}

function capacityObservation(
  overrides: Partial<AccessRuntimeCapacityObservation> = {}
): AccessRuntimeCapacityObservation {
  return Object.freeze({
    status: "complete",
    observedAt: 1_000,
    script: "access-runtime.js",
    scriptExists: true,
    requiredRam: 84.55,
    targetRam: 128,
    targetCost: 7_040_000,
    money: 8_000_000,
    hosts: Object.freeze([{ hostname: "runtime", maxRam: 128, freeRam: 100 }]),
    runningHost: "runtime",
    purchasedServers: Object.freeze(["runtime"]),
    purchasedServerRam: 128,
    serverLimit: 25,
    maximumPurchasedServerRam: 1_048_576,
    errors: Object.freeze([]),
    ...overrides,
  });
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
