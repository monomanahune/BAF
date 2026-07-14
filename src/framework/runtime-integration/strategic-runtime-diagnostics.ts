import type { NS } from "@ns";
import type {
  StrategicRuntimeCycleRecord,
  StrategicRuntimeState,
} from "./strategic-runtime-model";

export interface StrategicRuntimeDiagnosticsSink {
  record(record: StrategicRuntimeCycleRecord, state: StrategicRuntimeState): void;
  latest(): StrategicRuntimeCycleRecord | null;
}

export class InMemoryStrategicRuntimeDiagnosticsSink implements StrategicRuntimeDiagnosticsSink {
  private lastRecord: StrategicRuntimeCycleRecord | null = null;

  record(record: StrategicRuntimeCycleRecord): void {
    this.lastRecord = record;
  }

  latest(): StrategicRuntimeCycleRecord | null {
    return this.lastRecord;
  }
}

export class NsStrategicRuntimeDiagnosticsSink implements StrategicRuntimeDiagnosticsSink {
  private lastRecord: StrategicRuntimeCycleRecord | null = null;

  constructor(private readonly ns: NS) {}

  record(record: StrategicRuntimeCycleRecord, state: StrategicRuntimeState): void {
    this.lastRecord = record;

    if (record.status === "not-due") {
      this.ns.print(`[STRATEGY][RUNTIME] status=${record.status} next=${state.nextEligibleAt ?? record.scheduling.nextEligibleAt ?? "unknown"}`);
      return;
    }

    this.ns.tprint(
      `[STRATEGY][RUNTIME] status=${record.status} input=${record.input?.status ?? "none"} ` +
      `advisory=${record.advisoryResult?.status ?? "none"} next=${state.nextEligibleAt ?? "normal-interval"}`
    );

    if (record.advisoryResult?.decisionResult?.selectedDecision) {
      this.ns.tprint(
        `[STRATEGY][RUNTIME] decision=${record.advisoryResult.decisionResult.selectedDecision.id} ` +
        `readiness=${record.advisoryResult.status}`
      );
    }

    for (const warning of record.warnings) {
      this.ns.print(`[STRATEGY][RUNTIME][WARN] ${warning.code}${warning.subject ? ` subject=${warning.subject}` : ""} | ${warning.message}`);
    }

    for (const error of record.errors) {
      this.ns.tprint(`[STRATEGY][RUNTIME][ERROR] ${error.code}${error.subject ? ` subject=${error.subject}` : ""} | ${error.message}`);
    }
  }

  latest(): StrategicRuntimeCycleRecord | null {
    return this.lastRecord;
  }
}
