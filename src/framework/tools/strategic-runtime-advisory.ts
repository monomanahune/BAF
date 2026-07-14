import type { NS } from "@ns";
import { determineRunState } from "../state/run-state-machine";
import { GameContext } from "../context/game-context";
import { analyzeBottleneck } from "../decision/bottleneck-analyzer";
import { NsStrategicRuntimeDiagnosticsSink } from "../runtime-integration/strategic-runtime-diagnostics";
import { StrategicRuntimeInputAssembler } from "../runtime-integration/strategic-runtime-input-assembler";
import {
  createDefaultStrategicRuntimeConfiguration,
  createDefaultStrategicRuntimeSchedule,
  type StrategicRuntimeCycleRecord,
} from "../runtime-integration/strategic-runtime-model";
import { StrategicRuntimeCoordinator } from "../runtime-integration/strategic-runtime-coordinator";
import { StrategicRuntimeScheduler } from "../runtime-integration/strategic-runtime-scheduler";

export async function main(ns: NS): Promise<void> {
  const now = Date.now();
  const schedule = Object.freeze({
    ...createDefaultStrategicRuntimeSchedule(),
    enabled: getBooleanFlag(ns, "--disabled") ? false : true,
    minimumIntervalMs: getNumberFlag(ns, "--interval") ?? createDefaultStrategicRuntimeSchedule().minimumIntervalMs,
    failureRetryDelayMs: getNumberFlag(ns, "--retry") ?? createDefaultStrategicRuntimeSchedule().failureRetryDelayMs,
  });
  const configuration = createDefaultStrategicRuntimeConfiguration({
    goal: getStringFlag(ns, "--goal") ?? "complete-bitnode",
    financialReserve: getNumberFlag(ns, "--reserve") ?? 0,
    horizonSeconds: getNumberFlag(ns, "--horizon") ?? 3_600,
    schedule,
  });
  const context = new GameContext(ns);
  const runState = determineRunState(ns, context);
  const bottleneck = analyzeBottleneck(ns, context);
  const coordinator = new StrategicRuntimeCoordinator(
    configuration,
    new StrategicRuntimeScheduler(),
    new StrategicRuntimeInputAssembler(ns, configuration),
    new NsStrategicRuntimeDiagnosticsSink(ns),
    () => now
  );

  const record = await coordinator.runIfDue({
    runState: runState.phase,
    bottleneck: bottleneck.bottleneck,
  });

  printRecord(ns, record, coordinator.getState());
}

function printRecord(
  ns: NS,
  record: StrategicRuntimeCycleRecord,
  state: ReturnType<StrategicRuntimeCoordinator["getState"]>
): void {
  ns.tprint(`[STRATEGY][RUNTIME][TOOL] status=${record.status} id=${record.id}`);
  ns.tprint(`[STRATEGY][RUNTIME][TIMING] attemptedAt=${record.attemptedAt} completedAt=${record.completedAt} duration=${record.durationMs}ms`);
  ns.tprint(`[STRATEGY][RUNTIME][SCHEDULE] ${record.scheduling.status} due=${record.scheduling.due} wait=${record.scheduling.waitMs}`);
  ns.tprint(`[STRATEGY][RUNTIME][STATE] lastAttempt=${state.lastAttemptAt ?? "none"} lastSuccess=${state.lastSuccessAt ?? "none"} failures=${state.consecutiveFailures} next=${state.nextEligibleAt ?? "normal-interval"}`);
  ns.tprint(`[STRATEGY][RUNTIME][INPUT] status=${record.input?.status ?? "none"} goal=${record.input?.goal ?? "none"} evaluators=${record.input?.opportunityEvaluators.length ?? 0}`);
  ns.tprint(`[STRATEGY][RUNTIME][SNAPSHOT] bitNode=${record.input?.progressionSnapshot?.bitNode ?? "unknown"} runState=${record.input?.runState ?? "unknown"} hacking=${record.input?.progressionSnapshot?.hackingLevel ?? "unknown"}`);
  ns.tprint(`[STRATEGY][RUNTIME][ADVISORY] status=${record.advisoryResult?.status ?? "none"} stoppedAt=${record.advisoryResult?.stoppedAt ?? "none"}`);
  ns.tprint(`[STRATEGY][RUNTIME][OBJECTIVE] status=${record.advisoryResult?.objectiveResult?.status ?? "none"} selected=${record.advisoryResult?.objectiveResult?.resolution?.selectedObjective ?? "none"}`);
  ns.tprint(`[STRATEGY][RUNTIME][DECISION] status=${record.advisoryResult?.decisionResult?.status ?? "none"} selected=${record.advisoryResult?.decisionResult?.selectedDecision?.id ?? "none"}`);
  ns.tprint(`[STRATEGY][RUNTIME][READINESS] ${record.advisoryResult?.readinessResult?.status ?? "not-evaluated"}`);

  for (const evaluation of record.advisoryResult?.decisionResult?.evaluatorResults ?? []) {
    ns.tprint(`[STRATEGY][RUNTIME][EVALUATOR] ${evaluation.evaluatorId} domain=${evaluation.domain} status=${evaluation.status} exec=${evaluation.executableOpportunities.length} theoretical=${evaluation.theoreticalOpportunities.length}`);
  }

  for (const warning of record.warnings) {
    ns.tprint(`[STRATEGY][RUNTIME][WARNING] ${warning.code}${warning.subject ? ` subject=${warning.subject}` : ""} | ${warning.message}`);
  }

  for (const error of record.errors) {
    ns.tprint(`[STRATEGY][RUNTIME][ERROR] ${error.code}${error.subject ? ` subject=${error.subject}` : ""} | ${error.message}`);
  }
}

function getStringFlag(ns: NS, name: string): string | null {
  const prefix = `${name}=`;
  const raw = ns.args.map((arg) => String(arg)).find((arg) => arg.startsWith(prefix));
  return raw ? raw.slice(prefix.length) : null;
}

function getNumberFlag(ns: NS, name: string): number | null {
  const raw = getStringFlag(ns, name);
  const parsed = raw === null ? NaN : Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function getBooleanFlag(ns: NS, name: string): boolean {
  return ns.args.map((arg) => String(arg)).includes(name);
}
