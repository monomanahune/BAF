import type { NS } from "@ns";
import { InMemoryStrategicRuntimeDiagnosticsSink } from "../runtime-integration/strategic-runtime-diagnostics";
import type { StrategicRuntimeInputAssembler } from "../runtime-integration/strategic-runtime-input-assembler";
import {
  createDefaultStrategicRuntimeConfiguration,
  createDefaultStrategicRuntimeSchedule,
} from "../runtime-integration/strategic-runtime-model";
import { StrategicRuntimeCoordinator } from "../runtime-integration/strategic-runtime-coordinator";
import { StrategicRuntimeScheduler } from "../runtime-integration/strategic-runtime-scheduler";

export async function main(ns: NS): Promise<void> {
  let tacticalContinuationCount = 0;
  const schedule = Object.freeze({
    ...createDefaultStrategicRuntimeSchedule(),
    minimumIntervalMs: 0,
  });
  const configuration = createDefaultStrategicRuntimeConfiguration({ schedule });
  const assembler = {
    assemble: () => {
      throw new Error("diagnostic strategic integration failure");
    },
  } as unknown as StrategicRuntimeInputAssembler;
  const coordinator = new StrategicRuntimeCoordinator(
    configuration,
    new StrategicRuntimeScheduler(),
    assembler,
    new InMemoryStrategicRuntimeDiagnosticsSink(),
    () => 1000
  );

  const record = await coordinator.runIfDue({
    runState: "bitnode-rush",
    bottleneck: "money",
  });

  tacticalContinuationCount++;

  if (record.status !== "failed") {
    throw new Error(`Expected failed strategic record, got ${record.status}.`);
  }

  if (tacticalContinuationCount !== 1) {
    throw new Error("Tactical continuation did not run after strategic failure.");
  }

  if (record.errors.length === 0) {
    throw new Error("Strategic integration failure was not recorded.");
  }

  ns.tprint("[TEST][PASS] autopilot-strategic-integration: tactical continuation after strategic failure");
  ns.tprint("[TEST] autopilot-strategic-integration: 1/1 PASS.");
}
