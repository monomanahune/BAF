import type { NS } from "@ns";
import type {
  StrategicDecision,
  StrategicGoal,
  StrategicObjective,
} from "../strategy/strategic-decision";
import type {
  StrategicExecutionReadinessCondition,
  StrategicExecutionReadinessSnapshot,
} from "../strategy/strategic-execution-readiness";
import type { StrategicRuntimeConfiguration, StrategicRuntimeCycleRecord, StrategicRuntimeIssue } from "./strategic-runtime-model";
import { strategicRuntimeIssue } from "./strategic-runtime-model";
import type {
  StrategicRuntimeReadinessAssemblyResult,
  StrategicRuntimeReadinessConfiguration,
} from "./strategic-runtime-readiness-model";

export interface StrategicRuntimeReadinessInputAssemblerOptions {
  readonly record: StrategicRuntimeCycleRecord;
  readonly decision: StrategicDecision;
  readonly observedAt: number;
  readonly runState: string | null;
  readonly extraConditions?: readonly StrategicExecutionReadinessCondition[];
}

export class StrategicRuntimeReadinessInputAssembler {
  constructor(
    private readonly ns: Pick<NS, "getServerMoneyAvailable">,
    private readonly runtimeConfiguration: StrategicRuntimeConfiguration,
    private readonly readinessConfiguration: StrategicRuntimeReadinessConfiguration
  ) {}

  assemble(options: StrategicRuntimeReadinessInputAssemblerOptions): StrategicRuntimeReadinessAssemblyResult {
    try {
      return this.assembleSafely(options);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return freezeResult({
        status: "failed",
        sourceRuntimeCycleId: options.record.id,
        advisoryCycleId: options.record.advisoryResult?.decisionResult?.cycleId ?? null,
        decisionCycleId: options.record.advisoryResult?.decisionResult?.cycleId ?? null,
        decisionId: options.decision.id,
        opportunityId: options.decision.opportunityId,
        domain: options.decision.domain,
        strategicGoal: options.record.advisoryResult?.decisionResult?.context.strategicGoal ?? null,
        activeObjective: options.record.advisoryResult?.decisionResult?.context.activeObjective ?? null,
        observedAt: options.observedAt,
        snapshot: null,
        warnings: [],
        errors: [strategicRuntimeIssue("readiness-assembly-failed", message)],
        explanation: `Runtime readiness input assembly failed: ${message}`,
      });
    }
  }

  private assembleSafely(options: StrategicRuntimeReadinessInputAssemblerOptions): StrategicRuntimeReadinessAssemblyResult {
    const warnings: StrategicRuntimeIssue[] = [];
    const errors: StrategicRuntimeIssue[] = [];
    const decisionResult = options.record.advisoryResult?.decisionResult ?? null;
    const selectedDecision = decisionResult?.selectedDecision ?? null;
    const sourceAgeMs = options.observedAt - options.record.completedAt;

    if (!Number.isFinite(options.observedAt) || options.observedAt < 0) {
      errors.push(strategicRuntimeIssue("invalid-readiness-observed-at", "Readiness observation timestamp must be finite and non-negative.", "observedAt"));
    }

    if (sourceAgeMs > this.readinessConfiguration.maximumSourceObservationAgeMs) {
      errors.push(strategicRuntimeIssue(
        "stale-readiness-source-record",
        `Source runtime record age ${sourceAgeMs}ms exceeds ${this.readinessConfiguration.maximumSourceObservationAgeMs}ms.`,
        options.record.id
      ));
    }

    if (sourceAgeMs < 0) {
      errors.push(strategicRuntimeIssue("invalid-readiness-source-age", "Readiness observation timestamp is earlier than the runtime record completion timestamp.", options.record.id));
    }

    if (decisionResult?.status !== "selected" || !selectedDecision) {
      errors.push(strategicRuntimeIssue("readiness-decision-not-selected", "Runtime record does not contain one selected strategic decision.", options.record.id));
    } else if (selectedDecision.id !== options.decision.id) {
      errors.push(strategicRuntimeIssue("readiness-decision-mismatch", "Provided decision does not match the runtime record selected decision.", options.decision.id));
    }

    if (options.decision.opportunityId !== options.decision.sourceOpportunity.id) {
      errors.push(strategicRuntimeIssue("readiness-opportunity-mismatch", "Decision opportunity id does not match source opportunity id.", options.decision.opportunityId));
    }

    if (options.decision.domain !== options.decision.sourceOpportunity.domain) {
      errors.push(strategicRuntimeIssue("readiness-domain-mismatch", "Decision domain does not match source opportunity domain.", options.decision.domain));
    }

    const strategicGoal = decisionResult?.context.strategicGoal ?? null;
    const activeObjective = decisionResult?.context.activeObjective ?? null;

    if (!strategicGoal) {
      errors.push(strategicRuntimeIssue("missing-readiness-goal", "Selected decision context does not contain a strategic goal."));
    }

    if (!activeObjective) {
      errors.push(strategicRuntimeIssue("missing-readiness-objective", "Selected decision context does not contain an active objective."));
    }

    const availableMoney = safeReadMoney(this.ns, errors);
    const financialReserve = this.runtimeConfiguration.financialReserve;

    if (!isValidMoney(availableMoney)) {
      errors.push(strategicRuntimeIssue("invalid-readiness-money", "Current available money must be finite and non-negative.", "availableMoney"));
    }

    if (!isValidMoney(financialReserve)) {
      errors.push(strategicRuntimeIssue("invalid-readiness-reserve", "Financial reserve must be finite and non-negative.", "financialReserve"));
    }

    const conditions = [
      condition(
        "runtime-readiness-observation",
        "observation",
        errors.length === 0 ? "satisfied" : "unknown",
        "runtime-readiness",
        options.observedAt,
        errors.length === 0
          ? "Runtime readiness observations were assembled."
          : "Runtime readiness observations contain invalid or unavailable facts."
      ),
      condition(
        "runtime-run-state-observed",
        "run-state",
        options.runState === null ? "unknown" : "satisfied",
        "runtime-readiness",
        options.runState ?? "unknown",
        options.runState === null
          ? "Current RunState is unknown."
          : `Current RunState is ${options.runState}.`
      ),
      ...(options.extraConditions ?? []),
    ].sort(compareConditions);

    const partial = conditions.some((entry) => entry.status === "unknown");
    const status = errors.some((error) => error.code.startsWith("stale-"))
      ? "stale"
      : errors.length > 0
        ? "invalid"
        : partial
          ? "partial"
          : "complete";

    const snapshot = errors.length === 0 && strategicGoal && activeObjective
      ? freezeSnapshot({
        observedAt: options.observedAt,
        decisionId: options.decision.id,
        decisionSelectedAt: options.record.completedAt,
        strategicGoal,
        activeObjective,
        availableMoney,
        financialReserve,
        tacticalPhase: options.runState ?? undefined,
        conditions,
        warnings: warnings.map((warning) => warning.message),
      })
      : null;

    return freezeResult({
      status,
      sourceRuntimeCycleId: options.record.id,
      advisoryCycleId: decisionResult?.cycleId ?? null,
      decisionCycleId: decisionResult?.cycleId ?? null,
      decisionId: options.decision.id,
      opportunityId: options.decision.opportunityId,
      domain: options.decision.domain,
      strategicGoal: strategicGoal as StrategicGoal | null,
      activeObjective: activeObjective as StrategicObjective | null,
      observedAt: options.observedAt,
      snapshot,
      warnings,
      errors,
      explanation: status === "complete"
        ? "Runtime readiness snapshot assembled from fresh observations."
        : `Runtime readiness snapshot assembly is ${status}.`,
    });
  }
}

function safeReadMoney(
  ns: Pick<NS, "getServerMoneyAvailable">,
  errors: StrategicRuntimeIssue[]
): number {
  try {
    return ns.getServerMoneyAvailable("home");
  } catch (error) {
    errors.push(strategicRuntimeIssue("readiness-money-unavailable", error instanceof Error ? error.message : String(error), "home"));
    return NaN;
  }
}

function isValidMoney(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function condition(
  id: string,
  kind: string,
  status: StrategicExecutionReadinessCondition["status"],
  source: string,
  evidence: string | number | boolean,
  explanation: string
): StrategicExecutionReadinessCondition {
  return Object.freeze({ id, kind, status, source, evidence, explanation });
}

function freezeSnapshot(input: StrategicExecutionReadinessSnapshot): StrategicExecutionReadinessSnapshot {
  return Object.freeze({
    ...input,
    conditions: Object.freeze([...input.conditions].sort(compareConditions)),
    warnings: Object.freeze([...(input.warnings ?? [])].sort()),
  });
}

function freezeResult(input: StrategicRuntimeReadinessAssemblyResult): StrategicRuntimeReadinessAssemblyResult {
  return Object.freeze({
    ...input,
    warnings: Object.freeze([...input.warnings].sort(compareIssues)),
    errors: Object.freeze([...input.errors].sort(compareIssues)),
  });
}

function compareConditions(
  a: StrategicExecutionReadinessCondition,
  b: StrategicExecutionReadinessCondition
): number {
  return `${a.id}|${a.kind}|${a.status}`.localeCompare(`${b.id}|${b.kind}|${b.status}`);
}

function compareIssues(a: StrategicRuntimeIssue, b: StrategicRuntimeIssue): number {
  return `${a.code}|${a.subject ?? ""}|${a.message}`.localeCompare(`${b.code}|${b.subject ?? ""}|${b.message}`);
}
