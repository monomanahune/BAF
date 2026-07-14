import type { NS } from "@ns";
import { createBootstrapConfiguration } from "../bootstrap/bootstrap-config.js";
import { BootstrapHandoffEvaluator } from "../bootstrap/bootstrap-handoff-evaluator.js";
import type {
  BootstrapCapabilityObservation,
  BootstrapObservation,
  BootstrapScriptObservation,
} from "../bootstrap/bootstrap-model.js";
import { BootstrapObserver } from "../bootstrap/bootstrap-observer.js";
import { BootstrapPlanner } from "../bootstrap/bootstrap-planner.js";
import { createDefaultBootstrapStages, type BootstrapStage } from "../bootstrap/bootstrap-stage.js";
import { BootstrapStageResolver } from "../bootstrap/bootstrap-stage-resolver.js";

type DiagnosticScenario =
  | "normal"
  | "missing-dependencies"
  | "insufficient-ram"
  | "autopilot-active"
  | "stale"
  | "ambiguous-stages";

export async function main(ns: NS): Promise<void> {
  const simulatedHomeRam = parsePositiveNumber(ns.args[0]);
  const reserve = parseNonNegativeNumber(ns.args[1]) ?? 2;
  const scenario = parseScenario(ns.args[2]);
  const simulatedUsedRam = parseNonNegativeNumber(ns.args[3]) ?? 0;
  const configuration = createBootstrapConfiguration({ homeReserve: reserve });
  const now = Date.now();
  const liveObservation = new BootstrapObserver(ns, configuration, () => now).observe();
  const observation = simulateObservation(
    liveObservation,
    simulatedHomeRam,
    simulatedUsedRam,
    scenario,
    configuration.maxObservationAgeMs
  );
  const resolver = new BootstrapStageResolver();
  let stages = createDefaultBootstrapStages();
  const initialResolution = resolver.resolve(observation, stages);
  if (scenario === "ambiguous-stages" && initialResolution.selectedStage) {
    stages = Object.freeze([
      ...stages,
      Object.freeze({
        ...initialResolution.selectedStage,
        id: `${initialResolution.selectedStage.id}-equivalent`,
      }),
    ]);
  }
  const resolution = resolver.resolve(observation, stages);
  const planning = new BootstrapPlanner().plan(observation, resolution, configuration);
  const handoff = new BootstrapHandoffEvaluator().evaluate(
    observation,
    resolution,
    "bootstrap-diagnostic-cycle",
    configuration,
    now
  );

  ns.tprint(`[BOOTSTRAP][DIAGNOSTIC] scenario=${scenario} source=${simulatedHomeRam === null ? "live" : "simulated"}`);
  ns.tprint(`[BOOTSTRAP][OBSERVATION] observedAt=${observation.observedAt} max=${formatUnknown(observation.homeMaxRam)} used=${formatUnknown(observation.homeUsedRam)} free=${formatUnknown(observation.homeFreeRam)} reserve=${observation.configuredHomeReserve}`);
  ns.tprint(`[BOOTSTRAP][NETWORK] discovered=${observation.discoveredServers?.join(",") ?? "unknown"} rooted=${observation.rootedServers?.join(",") ?? "unknown"}`);
  ns.tprint(`[BOOTSTRAP][PROGRAMS] available=${observation.availablePortPrograms?.join(",") || (observation.availablePortPrograms ? "none" : "unknown")}`);
  for (const capability of observation.capabilities) {
    ns.tprint(`[BOOTSTRAP][CAPABILITY] ${capability.capability}=${capability.status} | ${capability.explanation}`);
  }
  for (const script of observation.scriptRam) {
    ns.tprint(`[BOOTSTRAP][RAM] ${script.script} status=${script.status} ram=${formatUnknown(script.ram)}`);
  }
  for (const dependency of observation.autopilotDependencies.filter((entry) => entry.status !== "available")) {
    ns.tprint(`[BOOTSTRAP][DEPENDENCY] ${dependency.script}=${dependency.status}`);
  }
  ns.tprint(`[BOOTSTRAP][STAGE] status=${resolution.status} selected=${resolution.selectedStage?.id ?? "none"} completed=${resolution.completedStageIds.join(",") || "none"}`);
  for (const blocker of resolution.blockers) {
    ns.tprint(`[BOOTSTRAP][STAGE-BLOCKER] ${blocker.stageId} requires ${blocker.capability} (${blocker.capabilityStatus})`);
  }
  ns.tprint(`[BOOTSTRAP][PLAN] status=${planning.status} id=${planning.plan?.id ?? "none"}`);
  if (planning.plan) {
    ns.tprint(`[BOOTSTRAP][PLAN] spendable=${planning.plan.spendableBootstrapRam} stageBudget=${planning.plan.stageRamBudget} allowed=${planning.plan.allowedRam} planned=${planning.plan.plannedRam}`);
    for (const action of planning.plan.actions) {
      ns.tprint(`[BOOTSTRAP][ACTION] ${action.order} ${action.kind} target=${action.target ?? "none"} ram=${action.estimatedRam} behavior=${action.behavior}`);
    }
    for (const skipped of planning.plan.skippedActions) {
      ns.tprint(`[BOOTSTRAP][SKIPPED] ${skipped.kind} target=${skipped.target ?? "none"} ram=${skipped.estimatedRam} | ${skipped.reason}`);
    }
  }
  ns.tprint(`[BOOTSTRAP][HANDOFF] status=${handoff.status} age=${formatUnknown(handoff.observationAgeMs)} availableAfterCleanup=${formatUnknown(handoff.availableRamAfterCleanup)} required=${formatUnknown(handoff.requiredRam)} alreadyActive=${handoff.alreadyActive}`);
  if (handoff.handoff) {
    ns.tprint(`[BOOTSTRAP][HANDOFF] id=${handoff.handoff.id} script=${handoff.handoff.autopilotScript} cleanup=${handoff.handoff.processesToStop.map((process) => process.pid).join(",") || "none"}`);
  }
  for (const value of [...observation.warnings, ...observation.errors, ...handoff.blockers]) {
    ns.tprint(`[BOOTSTRAP][DIAGNOSTIC-ISSUE] ${value.code}${value.subject ? ` subject=${value.subject}` : ""} | ${value.message}`);
  }
  ns.tprint("[BOOTSTRAP][DIAGNOSTIC] No action, worker, cleanup or Autopilot launch was executed.");
}

function simulateObservation(
  source: BootstrapObservation,
  homeRam: number | null,
  usedRam: number,
  scenario: DiagnosticScenario,
  maxAgeMs: number
): BootstrapObservation {
  let dependencies = source.autopilotDependencies;
  if (scenario === "missing-dependencies" && dependencies.length > 0) {
    dependencies = Object.freeze(dependencies.map((entry, index): BootstrapScriptObservation =>
      index === 0
        ? Object.freeze({ ...entry, status: "unavailable", ram: null, explanation: "Dependency removed by diagnostic simulation." })
        : entry
    ));
  }
  const simulatedMax = homeRam ?? source.homeMaxRam;
  const simulatedUsed = homeRam === null ? source.homeUsedRam : Math.min(homeRam, usedRam);
  const simulatedFree = simulatedMax !== null && simulatedUsed !== null
    ? Math.max(0, simulatedMax - simulatedUsed)
    : null;
  const autopilotRam = source.scriptRam.find((entry) => entry.script === "autopilot-v2.js")?.ram ?? null;
  const ramAvailable = scenario === "insufficient-ram"
    ? false
    : simulatedFree !== null && autopilotRam !== null
      ? Math.max(0, simulatedFree - source.configuredHomeReserve) >= autopilotRam
      : null;
  const capabilities = replaceCapabilities(source.capabilities, [
    capability(
      "full-autopilot-dependencies-available",
      dependencies.every((entry) => entry.status === "available") ? "available" : "unavailable",
      "Diagnostic dependency simulation."
    ),
    capability(
      "full-autopilot-ram-available",
      ramAvailable === null ? "unknown" : ramAvailable ? "available" : "unavailable",
      "Diagnostic Home RAM simulation."
    ),
    capability(
      "full-autopilot-active",
      scenario === "autopilot-active" ? "available" : "unavailable",
      "Diagnostic process simulation."
    ),
    capability(
      "lightweight-execution-complete",
      ramAvailable === true || capabilityStatus(source, "lightweight-worker-active") === "available"
        ? "available"
        : ramAvailable === null
          ? "unknown"
          : "unavailable",
      "Diagnostic stage simulation."
    ),
  ]);

  return Object.freeze({
    ...source,
    observedAt: scenario === "stale" ? source.observedAt - maxAgeMs - 1 : source.observedAt,
    homeMaxRam: simulatedMax,
    homeUsedRam: simulatedUsed,
    homeFreeRam: simulatedFree,
    autopilotDependencies: dependencies,
    capabilities,
  });
}

function replaceCapabilities(
  source: readonly BootstrapCapabilityObservation[],
  replacements: readonly BootstrapCapabilityObservation[]
): readonly BootstrapCapabilityObservation[] {
  const values = new Map(source.map((entry) => [entry.capability, entry]));
  for (const replacement of replacements) values.set(replacement.capability, replacement);
  return Object.freeze([...values.values()].sort((a, b) => a.capability.localeCompare(b.capability)));
}

function capability(
  id: BootstrapCapabilityObservation["capability"],
  status: BootstrapCapabilityObservation["status"],
  explanation: string
): BootstrapCapabilityObservation {
  return Object.freeze({ capability: id, status, explanation });
}

function capabilityStatus(
  observation: BootstrapObservation,
  id: BootstrapCapabilityObservation["capability"]
): BootstrapCapabilityObservation["status"] {
  return observation.capabilities.find((entry) => entry.capability === id)?.status ?? "unknown";
}

function parseScenario(value: string | number | boolean | undefined): DiagnosticScenario {
  const supported: readonly DiagnosticScenario[] = [
    "normal",
    "missing-dependencies",
    "insufficient-ram",
    "autopilot-active",
    "stale",
    "ambiguous-stages",
  ];
  return typeof value === "string" && supported.includes(value as DiagnosticScenario)
    ? value as DiagnosticScenario
    : "normal";
}

function parseNonNegativeNumber(value: string | number | boolean | undefined): number | null {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function parsePositiveNumber(value: string | number | boolean | undefined): number | null {
  const parsed = parseNonNegativeNumber(value);
  return parsed !== null && parsed > 0 ? parsed : null;
}

function formatUnknown(value: number | null): string {
  return value === null ? "unknown" : String(value);
}
