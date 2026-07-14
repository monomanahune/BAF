import type { NS } from "@ns";
import type { StrategicRuntimeExecutionRecord } from "./strategic-runtime-execution-model";

export interface StrategicRuntimeExecutionDiagnosticsSink {
  record(record: StrategicRuntimeExecutionRecord): void;
}

export class NoopStrategicRuntimeExecutionDiagnosticsSink implements StrategicRuntimeExecutionDiagnosticsSink {
  record(_record: StrategicRuntimeExecutionRecord): void {
    // Intentionally empty.
  }
}

export class NsStrategicRuntimeExecutionDiagnosticsSink implements StrategicRuntimeExecutionDiagnosticsSink {
  constructor(private readonly ns: NS) {}

  record(record: StrategicRuntimeExecutionRecord): void {
    this.ns.print(
      `[STRATEGY][EXECUTION] status=${record.status} ` +
      `approval=${record.approvalDecision.status} ` +
      `gateway=${record.gatewayResult?.status ?? "none"} ` +
      `adapter=${record.executionResult?.status ?? "none"} ` +
      `dryRun=${record.executionAttempt?.dryRun ?? "none"} | ${record.explanation}`
    );
  }
}

export function renderStrategicRuntimeExecutionRecord(
  record: StrategicRuntimeExecutionRecord
): readonly string[] {
  const domainResult = record.executionResult?.domainResult ?? null;

  return Object.freeze([
    `[RUNTIME][EXECUTION] id=${record.id} status=${record.status} durationMs=${record.durationMs}`,
    `[RUNTIME][EXECUTION][TRACE] runtime=${record.sourceRuntimeCycleId} readiness=${record.readinessRecordId} decision=${record.decisionId ?? "none"} opportunity=${record.opportunityId ?? "none"} domain=${record.domain ?? "none"}`,
    `[RUNTIME][EXECUTION][APPROVAL] status=${record.approvalDecision.status} policy=${record.approvalDecision.policyId}@${record.approvalDecision.policyVersion} dryRun=${record.approvalDecision.dryRun}`,
    `[RUNTIME][EXECUTION][GATEWAY] status=${record.gatewayResult?.status ?? "none"} handoff=${record.gatewayResult?.handoff?.id ?? "none"}`,
    `[RUNTIME][EXECUTION][ADAPTER] status=${record.executionResult?.status ?? "none"} executor=${record.executionResult?.executorId ?? "none"} dryRun=${record.executionResult?.dryRun ?? "none"}`,
    `[RUNTIME][EXECUTION][DOMAIN] status=${domainResult?.status ?? "none"} spent=${domainResult?.amountSpent ?? 0} ramGained=${domainResult?.ramGained ?? 0} requested=${domainResult?.actionsRequested ?? 0} succeeded=${domainResult?.actionsSucceeded ?? 0} failed=${domainResult?.actionsFailed ?? 0}`,
    `[RUNTIME][EXECUTION][ERRORS] warnings=${record.warnings.length} errors=${record.errors.length}`,
    `[RUNTIME][EXECUTION][EXPLANATION] ${record.explanation}`,
  ]);
}
