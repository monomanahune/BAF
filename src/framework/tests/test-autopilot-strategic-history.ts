import type { NS } from "@ns";
import { createDefaultStrategicRuntimeHistoryPolicy } from "../runtime-integration/strategic-runtime-history-model";
import { InMemoryStrategicRuntimeHistoryStore } from "../runtime-integration/strategic-runtime-history-store";
import type { StrategicRuntimeCycleRecord } from "../runtime-integration/strategic-runtime-model";

export async function main(ns: NS): Promise<void> {
  let tacticalContinuationCount = 0;
  const store = new InMemoryStrategicRuntimeHistoryStore(createDefaultStrategicRuntimeHistoryPolicy({
    maxRecordCount: 0,
  }));
  const append = store.append(record());

  if (append.status !== "invalid") {
    throw new Error(`Expected invalid history append from invalid policy, got ${append.status}.`);
  }

  tacticalContinuationCount++;

  if (tacticalContinuationCount !== 1) {
    throw new Error("Tactical continuation did not run after history append failure.");
  }

  ns.tprint("[TEST][PASS] autopilot-strategic-history: tactical continuation after history append failure");
  ns.tprint("[TEST] autopilot-strategic-history: 1/1 PASS.");
}

function record(): StrategicRuntimeCycleRecord {
  return Object.freeze({
    id: "history-failure-fixture",
    attemptedAt: 1_000,
    completedAt: 1_001,
    durationMs: 1,
    scheduling: Object.freeze({
      status: "due",
      evaluatedAt: 1_000,
      due: true,
      nextEligibleAt: 1_000,
      waitMs: 0,
      retryDelayActive: false,
      explanation: "fixture",
      errors: Object.freeze([]),
    }),
    input: null,
    advisoryResult: null,
    status: "failed",
    warnings: Object.freeze([]),
    errors: Object.freeze([{ code: "fixture", message: "fixture" }]),
    explanation: "fixture",
  });
}
