import type {
  BootstrapConfiguration,
  BootstrapHandoff,
  BootstrapHandoffReadinessResult,
  BootstrapIssue,
  BootstrapManagedProcess,
  BootstrapObservation,
} from "./bootstrap-model.js";
import type { BootstrapStageResolution } from "./bootstrap-stage-resolver.js";

export class BootstrapHandoffEvaluator {
  evaluate(
    observation: BootstrapObservation,
    resolution: BootstrapStageResolution,
    sourceCycleId: string,
    configuration: BootstrapConfiguration,
    evaluatedAt: number
  ): BootstrapHandoffReadinessResult {
    const blockers: BootstrapIssue[] = [];
    const warnings = [...observation.warnings];

    if (!Number.isFinite(evaluatedAt)
      || !Number.isFinite(configuration.maxObservationAgeMs)
      || configuration.maxObservationAgeMs < 0
      || !Number.isFinite(configuration.homeReserve)
      || configuration.homeReserve < 0) {
      return result({
        status: "invalid",
        evaluatedAt,
        observationAgeMs: null,
        availableRamAfterCleanup: null,
        requiredRam: null,
        alreadyActive: false,
        blockers: [issue("invalid-handoff-configuration", "Handoff timing and reserve configuration must be finite and non-negative.")],
        warnings,
        handoff: null,
        explanation: "Bootstrap handoff configuration is invalid.",
      });
    }

    const age = evaluatedAt - observation.observedAt;
    if (!Number.isFinite(age) || age < 0) {
      return result({
        status: "invalid",
        evaluatedAt,
        observationAgeMs: age,
        availableRamAfterCleanup: null,
        requiredRam: null,
        alreadyActive: false,
        blockers: [issue("invalid-observation-time", "Bootstrap observation timestamp is later than handoff evaluation time.")],
        warnings,
        handoff: null,
        explanation: "Bootstrap handoff rejected an invalid observation timestamp.",
      });
    }

    const alreadyActive = capabilityAvailable(observation, "full-autopilot-active");
    if (alreadyActive) {
      return result({
        status: "waiting",
        evaluatedAt,
        observationAgeMs: age,
        availableRamAfterCleanup: observation.homeFreeRam,
        requiredRam: findAutopilotRam(observation, configuration.autopilotScript),
        alreadyActive: true,
        blockers: [],
        warnings,
        handoff: null,
        explanation: "The full Autopilot is already active; no additional launch is allowed.",
      });
    }

    if (age > configuration.maxObservationAgeMs) {
      return result({
        status: "stale",
        evaluatedAt,
        observationAgeMs: age,
        availableRamAfterCleanup: null,
        requiredRam: findAutopilotRam(observation, configuration.autopilotScript),
        alreadyActive: false,
        blockers: [issue("stale-observation", `Observation age ${age} ms exceeds ${configuration.maxObservationAgeMs} ms.`)],
        warnings,
        handoff: null,
        explanation: "Bootstrap handoff requires a fresh observation.",
      });
    }

    if (resolution.status !== "selected" || !resolution.selectedStage) {
      blockers.push(issue(
        "handoff-stage-not-selected",
        `Handoff requires a selected stage; resolution status is ${resolution.status}.`
      ));
    } else if (!resolution.selectedStage.canProduceHandoff) {
      return result({
        status: "waiting",
        evaluatedAt,
        observationAgeMs: age,
        availableRamAfterCleanup: calculateAvailableAfterCleanup(observation, configuration.homeReserve),
        requiredRam: findAutopilotRam(observation, configuration.autopilotScript),
        alreadyActive: false,
        blockers: [],
        warnings,
        handoff: null,
        explanation: `Stage ${resolution.selectedStage.id} does not authorize handoff.`,
      });
    }

    const requiredRam = findAutopilotRam(observation, configuration.autopilotScript);
    const availableAfterCleanup = calculateAvailableAfterCleanup(observation, configuration.homeReserve);
    if (!capabilityAvailable(observation, "full-autopilot-script-available")) {
      blockers.push(issue("autopilot-script-unavailable", `${configuration.autopilotScript} is unavailable or its state is unknown.`));
    }
    if (!capabilityAvailable(observation, "full-autopilot-dependencies-available")) {
      blockers.push(issue("autopilot-dependencies-unavailable", "At least one configured full Autopilot dependency is unavailable or unknown."));
    }
    if (requiredRam === null) {
      blockers.push(issue("autopilot-ram-unknown", "Full Autopilot RAM cost is unknown."));
    }
    if (availableAfterCleanup === null) {
      blockers.push(issue("handoff-ram-unknown", "Home free RAM or Bootstrap cleanup RAM is unknown."));
    } else if (requiredRam !== null && availableAfterCleanup < requiredRam) {
      blockers.push(issue(
        "insufficient-handoff-ram",
        `Available RAM after cleanup ${availableAfterCleanup} GB is below required ${requiredRam} GB.`
      ));
    }
    if (!capabilityAvailable(observation, "handoff-cleanup-ready") || observation.managedProcesses === null) {
      blockers.push(issue("handoff-cleanup-unavailable", "Bootstrap-managed processes cannot be identified safely."));
    }
    if (!configuration.autopilotScript || configuration.autopilotArgs.some((argument) => !isValidArgument(argument))) {
      blockers.push(issue("invalid-autopilot-launch", "Autopilot script or arguments are invalid."));
    }

    if (blockers.length > 0 || !resolution.selectedStage || requiredRam === null) {
      return result({
        status: resolution.status === "invalid" || resolution.status === "failed" ? "invalid" : "blocked",
        evaluatedAt,
        observationAgeMs: age,
        availableRamAfterCleanup: availableAfterCleanup,
        requiredRam,
        alreadyActive: false,
        blockers,
        warnings,
        handoff: null,
        explanation: `Bootstrap handoff is blocked by ${blockers.length} validation condition(s).`,
      });
    }

    const processesToStop = Object.freeze([...(observation.managedProcesses ?? [])]
      .sort(compareProcesses));
    const source = [
      sourceCycleId,
      resolution.selectedStage.id,
      observation.observedAt,
      configuration.autopilotScript,
      configuration.autopilotArgs.join(","),
      requiredRam,
      configuration.homeReserve,
      ...processesToStop.map((process) => `${process.host}:${process.pid}`),
    ].join("|");
    const handoff: BootstrapHandoff = Object.freeze({
      id: `bootstrap-handoff:${hashString(source)}`,
      createdAt: evaluatedAt,
      sourceCycleId,
      sourceStageId: resolution.selectedStage.id,
      autopilotScript: configuration.autopilotScript,
      autopilotArgs: Object.freeze([...configuration.autopilotArgs]),
      requiredRam,
      preservedHomeReserve: configuration.homeReserve,
      processesToStop,
      explanation: `Fresh readiness validation permits one launch of ${configuration.autopilotScript}.`,
    });

    return result({
      status: "ready",
      evaluatedAt,
      observationAgeMs: age,
      availableRamAfterCleanup: availableAfterCleanup,
      requiredRam,
      alreadyActive: false,
      blockers: [],
      warnings,
      handoff,
      explanation: handoff.explanation,
    });
  }
}

function calculateAvailableAfterCleanup(
  observation: BootstrapObservation,
  reserve: number
): number | null {
  if (observation.homeFreeRam === null || observation.managedProcesses === null) return null;
  const homeProcesses = observation.managedProcesses.filter((process) => process.host === "home");
  if (homeProcesses.some((process) => process.ramUsage === null)) return null;
  if (observation.bootstrapProcess?.host !== "home" || observation.bootstrapProcess.ramUsage === null) return null;
  const reclaimable = homeProcesses.reduce((sum, process) => sum + (process.ramUsage ?? 0), 0);
  return Math.max(0, observation.homeFreeRam + reclaimable + observation.bootstrapProcess.ramUsage - reserve);
}

function findAutopilotRam(observation: BootstrapObservation, script: string): number | null {
  return observation.scriptRam.find((entry) => entry.script === script)?.ram ?? null;
}

function capabilityAvailable(
  observation: BootstrapObservation,
  capability: BootstrapObservation["capabilities"][number]["capability"]
): boolean {
  return observation.capabilities.find((entry) => entry.capability === capability)?.status === "available";
}

function compareProcesses(a: BootstrapManagedProcess, b: BootstrapManagedProcess): number {
  return a.host.localeCompare(b.host) || a.pid - b.pid;
}

function isValidArgument(value: unknown): boolean {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

function result(value: BootstrapHandoffReadinessResult): BootstrapHandoffReadinessResult {
  return Object.freeze({
    ...value,
    blockers: Object.freeze([...value.blockers].sort((a, b) => issueSignature(a).localeCompare(issueSignature(b)))),
    warnings: Object.freeze([...value.warnings].sort((a, b) => issueSignature(a).localeCompare(issueSignature(b)))),
  });
}

function issue(code: string, message: string): BootstrapIssue {
  return Object.freeze({ code, message });
}

function issueSignature(value: BootstrapIssue): string {
  return [value.code, value.subject ?? "", value.message].join("|");
}

function hashString(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
