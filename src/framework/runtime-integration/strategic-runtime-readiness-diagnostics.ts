import type { NS } from "@ns";
import type { StrategicRuntimeReadinessRecord } from "./strategic-runtime-readiness-model";

export interface StrategicRuntimeReadinessDiagnosticsSink {
  record(record: StrategicRuntimeReadinessRecord): void;
  latest(): StrategicRuntimeReadinessRecord | null;
}

export class InMemoryStrategicRuntimeReadinessDiagnosticsSink implements StrategicRuntimeReadinessDiagnosticsSink {
  private lastRecord: StrategicRuntimeReadinessRecord | null = null;

  record(record: StrategicRuntimeReadinessRecord): void {
    this.lastRecord = record;
  }

  latest(): StrategicRuntimeReadinessRecord | null {
    return this.lastRecord;
  }
}

export class NsStrategicRuntimeReadinessDiagnosticsSink implements StrategicRuntimeReadinessDiagnosticsSink {
  private lastRecord: StrategicRuntimeReadinessRecord | null = null;

  constructor(private readonly ns: NS) {}

  record(record: StrategicRuntimeReadinessRecord): void {
    this.lastRecord = record;

    if (record.status === "not-applicable") {
      this.ns.print(`[STRATEGY][READINESS] status=${record.status} source=${record.sourceRuntimeCycleId}`);
      return;
    }

    this.ns.tprint(
      `[STRATEGY][READINESS] status=${record.status} assembly=${record.assemblyResult?.status ?? "none"} ` +
      `readiness=${record.readinessResult?.status ?? "none"} decision=${record.decisionId ?? "none"}`
    );

    for (const warning of record.warnings) {
      this.ns.print(`[STRATEGY][READINESS][WARN] ${warning.code}${warning.subject ? ` subject=${warning.subject}` : ""} | ${warning.message}`);
    }

    for (const error of record.errors) {
      this.ns.tprint(`[STRATEGY][READINESS][ERROR] ${error.code}${error.subject ? ` subject=${error.subject}` : ""} | ${error.message}`);
    }
  }

  latest(): StrategicRuntimeReadinessRecord | null {
    return this.lastRecord;
  }
}
