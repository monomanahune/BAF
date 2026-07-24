import type { NS } from "@ns";
import {
  AccessRecoveryEvidenceStore,
  type AccessRecoveryEvidenceEntry,
  type AccessRecoveryRuntimeSnapshot,
} from "../progression/access-recovery-evidence";
import { assert, assertEqual } from "./access-test-fixtures";

export async function main(ns: NS): Promise<void> {
  await testCompaction();
  await testBoundedRetention();
  await testRemoteRuntimeSynchronizesHome();
  testPreviousRunIsIgnored();
  testMalformedRead();
  ns.tprint("[TEST] access-recovery-evidence: 5/5 PASS.");
}

async function testCompaction(): Promise<void> {
  const memory = fileMemory();
  const store = new AccessRecoveryEvidenceStore(memory.ns, "/data/test-access.json", 4);
  await store.append(sample("waiting"));
  const second = await store.append(sample("waiting", 2_000));
  assertEqual(second.entries.length, 1, "Repeated equivalent state must be compacted.");
  assertEqual(second.entries[0]?.repeatCount, 2, "Compacted state must preserve repeat count.");
  assertEqual(second.entries[0]?.firstObservedAt, 1_000, "Compaction must preserve transition start.");
  assertEqual(second.entries[0]?.lastObservedAt, 2_000, "Compaction must retain the latest observation.");
}

async function testBoundedRetention(): Promise<void> {
  const memory = fileMemory();
  const store = new AccessRecoveryEvidenceStore(memory.ns, "/data/test-access.json", 2);
  await store.append(sample("waiting"));
  await store.append(sample("acquired", 2_000));
  const result = await store.append(sample("nothing", 3_000));
  assertEqual(result.entries.length, 2, "History must obey its explicit bound.");
  assertEqual(result.droppedCount, 1, "Dropped transition count must remain visible.");
  assertEqual(result.entries[0]?.sequence, 2, "Oldest transition must be trimmed deterministically.");
}

function testMalformedRead(): void {
  const memory = fileMemory("{broken");
  const result = new AccessRecoveryEvidenceStore(memory.ns, "/data/test-access.json", 4).read();
  assertEqual(result.entries.length, 0, "Malformed evidence must not fabricate entries.");
  assert(result.warnings.length === 1, "Malformed evidence must remain explicit.");
}

function testPreviousRunIsIgnored(): void {
  const raw = JSON.stringify({
    version: 1,
    runId: "2:old:old",
    limit: 4,
    nextSequence: 2,
    droppedCount: 0,
    entries: [],
  });
  const ns = {
    read: () => raw,
    getResetInfo: () => ({ currentNode: 2, lastNodeReset: 20, lastAugReset: 10 }),
  } as unknown as NS;
  const result = new AccessRecoveryEvidenceStore(ns, "/data/test-access.json", 4).read();
  assertEqual(result.entries.length, 0, "Previous-run evidence must not enter the current validation.");
  assert(result.warnings[0]?.includes("previous"), "Run identity mismatch must be explicit.");
}

async function testRemoteRuntimeSynchronizesHome(): Promise<void> {
  const files: Record<string, string> = { home: "", fulcrumtech: "" };
  const runtimeNs = {
    getHostname: () => "fulcrumtech",
    read: () => files.fulcrumtech,
    write: async (_file: string, data: string) => { files.fulcrumtech = data; },
    scp: async (_file: string, destination: string, source = "fulcrumtech") => {
      if (!files[source]) return false;
      files[destination] = files[source];
      return true;
    },
  } as unknown as NS;
  await new AccessRecoveryEvidenceStore(runtimeNs, "/data/test-access.json", 4).append(sample("waiting"));
  assert(files.home.includes("\"capacity-cycle\""), "Evidence produced on an external runtime host must be synchronized to Home.");
}

function sample(
  status: string,
  observedAt = 1_000
): Omit<AccessRecoveryEvidenceEntry, "sequence" | "firstObservedAt" | "lastObservedAt" | "repeatCount" | "fingerprint"> {
  const runtime = runtimeSnapshot(observedAt);
  return Object.freeze({
    payload: Object.freeze({
      kind: "capacity-cycle" as const,
      cycleStatus: status,
      observationStatus: "complete",
      requiredRam: 84.55,
      targetRam: 128,
      cost: 7_040_000,
      availableMoney: 1_000_000,
      spendableMoney: 750_000,
      reserve: 250_000,
      validationStatus: "not-attempted",
      purchaseStatus: "not-attempted",
      purchaseAttempts: 0,
      acquiredHostname: null,
      acquiredRam: 0,
      errors: Object.freeze([]),
    }),
    before: runtime,
    after: runtime,
  });
}

function runtimeSnapshot(observedAt: number): AccessRecoveryRuntimeSnapshot {
  return Object.freeze({
    observedAt,
    rootedHostCount: 1,
    usableHostCount: 1,
    usableRam: 32,
    freeRam: 16,
    activeTacticalHostCount: 1,
    activeTacticalThreadCount: 4,
    activeTacticalHosts: Object.freeze(["home"]),
    homeReservedRam: 32,
    homeReservePreserved: true,
    hosts: Object.freeze([]),
    errors: Object.freeze([]),
  });
}

function fileMemory(initial = ""): { readonly ns: NS; readonly value: () => string } {
  let value = initial;
  return {
    ns: {
      read: () => value,
      write: async (_file: string, data: string) => { value = data; },
    } as unknown as NS,
    value: () => value,
  };
}
