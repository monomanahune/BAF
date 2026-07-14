import type {
  BootstrapAction,
  BootstrapCapabilityId,
  BootstrapConfiguration,
  BootstrapExecutionPlan,
  BootstrapIssue,
  BootstrapObservation,
  BootstrapOperationKind,
  BootstrapSkippedAction,
} from "./bootstrap-model.js";
import type { BootstrapStageResolution } from "./bootstrap-stage-resolver.js";

export type BootstrapPlanningStatus = "planned" | "no-plan" | "invalid" | "failed";

export interface BootstrapPlanningResult {
  readonly status: BootstrapPlanningStatus;
  readonly plan: BootstrapExecutionPlan | null;
  readonly errors: readonly BootstrapIssue[];
  readonly explanation: string;
}

export class BootstrapPlanner {
  plan(
    observation: BootstrapObservation,
    resolution: BootstrapStageResolution,
    configuration: BootstrapConfiguration
  ): BootstrapPlanningResult {
    try {
      return planSafely(observation, resolution, configuration);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return freezePlanningResult({
        status: "failed",
        plan: null,
        errors: [issue("bootstrap-planning-failed", message)],
        explanation: `Bootstrap planning failed unexpectedly: ${message}`,
      });
    }
  }
}

function planSafely(
  observation: BootstrapObservation,
  resolution: BootstrapStageResolution,
  configuration: BootstrapConfiguration
): BootstrapPlanningResult {
  if (resolution.status !== "selected" || !resolution.selectedStage) {
    return freezePlanningResult({
      status: "no-plan",
      plan: null,
      errors: [],
      explanation: `No plan is produced for stage resolution status ${resolution.status}.`,
    });
  }
  if (observation.homeFreeRam === null) {
    return freezePlanningResult({
      status: "invalid",
      plan: null,
      errors: [issue("unknown-home-free-ram", "Bootstrap planning requires known Home free RAM.")],
      explanation: "Bootstrap planning cannot safely calculate its RAM budget.",
    });
  }
  if (observation.configuredHomeReserve !== configuration.homeReserve) {
    return freezePlanningResult({
      status: "invalid",
      plan: null,
      errors: [issue("reserve-mismatch", "Observation and Bootstrap configuration use different Home reserves.")],
      explanation: "Bootstrap planning rejected an inconsistent Home reserve.",
    });
  }

  const stage = resolution.selectedStage;
  const spendableBootstrapRam = Math.max(0, observation.homeFreeRam - configuration.homeReserve);
  const allowedRam = Math.min(spendableBootstrapRam, stage.maxRamBudget);
  const derived = deriveActions(observation, stage.allowedOperations, configuration, allowedRam);
  const accepted: BootstrapAction[] = [];
  const skipped: BootstrapSkippedAction[] = [...derived.skipped];
  let plannedRam = 0;

  for (const action of derived.actions.sort(compareActions)) {
    if (plannedRam + action.estimatedRam > allowedRam) {
      skipped.push(Object.freeze({
        actionId: action.id,
        kind: action.kind,
        target: action.target,
        estimatedRam: action.estimatedRam,
        reason: `Action would exceed allowed Bootstrap RAM ${allowedRam} GB.`,
      }));
      continue;
    }
    accepted.push(action);
    plannedRam += action.estimatedRam;
  }

  const expectedCapabilities = Object.freeze([...new Set(accepted
    .flatMap((action) => action.expectedCapabilities))].sort());
  const planSource = [
    observation.observedAt,
    stage.id,
    observation.homeFreeRam,
    configuration.homeReserve,
    allowedRam,
    ...accepted.map(actionSignature),
    ...skipped.map((action) => `${action.actionId}:${action.reason}`).sort(),
  ].join("|");
  const plan: BootstrapExecutionPlan = Object.freeze({
    id: `bootstrap-plan:${hashString(planSource)}`,
    observation,
    stageId: stage.id,
    homeFreeRam: observation.homeFreeRam,
    homeReserve: configuration.homeReserve,
    spendableBootstrapRam,
    stageRamBudget: stage.maxRamBudget,
    allowedRam,
    plannedRam,
    actions: Object.freeze(accepted),
    skippedActions: Object.freeze(skipped.sort((a, b) => a.actionId.localeCompare(b.actionId))),
    expectedCapabilities,
    warnings: Object.freeze([...observation.warnings]),
    explanation: accepted.length > 0
      ? `Planned ${accepted.length} action(s) using ${plannedRam}/${allowedRam} GB for stage ${stage.id}.`
      : `No mutation action is currently required or affordable for stage ${stage.id}.`,
  });

  return freezePlanningResult({
    status: "planned",
    plan,
    errors: [],
    explanation: plan.explanation,
  });
}

interface DerivedActions {
  readonly actions: BootstrapAction[];
  readonly skipped: BootstrapSkippedAction[];
}

function deriveActions(
  observation: BootstrapObservation,
  allowedOperations: readonly BootstrapOperationKind[],
  configuration: BootstrapConfiguration,
  allowedRam: number
): DerivedActions {
  const actions: BootstrapAction[] = [];
  const skipped: BootstrapSkippedAction[] = [];
  const allows = (kind: BootstrapOperationKind): boolean => allowedOperations.includes(kind);

  if (allows("discover-network")) {
    actions.push(action({
      kind: "discover-network",
      order: 10,
      target: "home",
      script: null,
      args: [],
      threads: 0,
      processId: null,
      requiredCapabilities: [],
      estimatedRam: 0,
      expectedCapabilities: ["network-discovery-available"],
      behavior: "observe",
      reason: "Retry the minimum network observation without executing strategy.",
    }));
  }

  if (allows("root-available-servers") && observation.servers && observation.availablePortPrograms) {
    for (const server of observation.servers) {
      if (server.hostname === "home" || server.rooted !== false || server.requiredPorts === null) continue;
      if (server.requiredPorts > observation.availablePortPrograms.length) continue;
      actions.push(action({
        kind: "root-available-servers",
        order: 20,
        target: server.hostname,
        script: null,
        args: observation.availablePortPrograms.slice(0, server.requiredPorts),
        threads: 0,
        processId: null,
        requiredCapabilities: ["network-discovery-available", "root-engine-available"],
        estimatedRam: 0,
        expectedCapabilities: ["network-expansion-complete"],
        behavior: "mutate",
        reason: `${server.hostname} requires ${server.requiredPorts} port(s), satisfied by currently available programs.`,
      }));
    }
  }

  if ((allows("deploy-lightweight-worker") || allows("start-lightweight-worker")) && observation.servers) {
    const workerRam = observation.scriptRam.find((entry) => entry.script === configuration.lightweightWorkerScript)?.ram ?? null;
    if (workerRam !== null) {
      const candidates = observation.servers
        .filter((server) => server.rooted === true && server.lightweightWorkerActive === false)
        .filter((server) => workerRamBudget(server.hostname, server.freeRam, configuration) >= workerRam)
        .sort((a, b) => Number(a.hostname === "home") - Number(b.hostname === "home") || a.hostname.localeCompare(b.hostname));
      let reservedForWorkers = 0;
      for (const server of candidates) {
        const remainingStageRam = Math.max(0, allowedRam - reservedForWorkers);
        const hostBudget = workerRamBudget(server.hostname, server.freeRam, configuration);
        const workerBudget = Math.min(remainingStageRam, hostBudget);
        const threads = Math.floor(workerBudget / workerRam);
        const estimatedRam = threads * workerRam;

        if (threads <= 0 || estimatedRam <= 0) {
          skipped.push(Object.freeze({
            actionId: `bootstrap-action:start-lightweight-worker:${server.hostname}`,
            kind: "start-lightweight-worker",
            target: server.hostname,
            estimatedRam: workerRam,
            reason: `Worker would exceed remaining Bootstrap RAM ${remainingStageRam} GB or host budget ${hostBudget} GB.`,
          }));
          continue;
        }
        if (server.lightweightWorkerDeployed === false && allows("deploy-lightweight-worker")) {
          actions.push(action({
            kind: "deploy-lightweight-worker",
            order: 30,
            target: server.hostname,
            script: configuration.lightweightWorkerScript,
            args: [],
            threads: 0,
            processId: null,
            requiredCapabilities: ["lightweight-worker-launchable"],
            estimatedRam: 0,
            expectedCapabilities: [],
            behavior: "mutate",
            reason: `Deploy the configured existing worker to ${server.hostname}.`,
          }));
        }
        if (allows("start-lightweight-worker")
          && (server.lightweightWorkerDeployed === true || server.lightweightWorkerDeployed === false)) {
          actions.push(action({
            kind: "start-lightweight-worker",
            order: 40,
            target: server.hostname,
            script: configuration.lightweightWorkerScript,
            args: configuration.lightweightWorkerArgs,
            threads,
            processId: null,
            requiredCapabilities: ["lightweight-worker-launchable"],
            estimatedRam,
            expectedCapabilities: ["lightweight-worker-active", "lightweight-execution-complete"],
            behavior: "mutate",
            reason: `Start ${threads} explicitly configured worker thread(s) on ${server.hostname}.`,
          }));
          reservedForWorkers += estimatedRam;
        }
      }
    }
  }

  if (allows("stop-bootstrap-process") && observation.managedProcesses) {
    for (const process of observation.managedProcesses) {
      actions.push(action({
        kind: "stop-bootstrap-process",
        order: 50,
        target: process.host,
        script: process.filename,
        args: process.args,
        threads: process.threads,
        processId: process.pid,
        requiredCapabilities: ["handoff-cleanup-ready"],
        estimatedRam: 0,
        expectedCapabilities: [],
        behavior: "mutate",
        reason: `Stop Bootstrap-owned process ${process.pid} before handoff.`,
      }));
    }
  }
  if (allows("prepare-handoff")) {
    actions.push(action({
      kind: "prepare-handoff",
      order: 60,
      target: "home",
      script: configuration.autopilotScript,
      args: configuration.autopilotArgs,
      threads: 1,
      processId: null,
      requiredCapabilities: [
        "full-autopilot-script-available",
        "full-autopilot-dependencies-available",
        "full-autopilot-ram-available",
      ],
      estimatedRam: 0,
      expectedCapabilities: [],
      behavior: "handoff",
      reason: "Prepare fresh validation for the one-way Autopilot handoff.",
    }));
  }

  return { actions, skipped };
}

function workerRamBudget(
  hostname: string,
  freeRam: number | null,
  configuration: BootstrapConfiguration
): number {
  if (freeRam === null) {
    return 0;
  }

  return hostname === "home"
    ? Math.max(0, freeRam - configuration.homeReserve)
    : freeRam;
}

function action(input: Omit<BootstrapAction, "id">): BootstrapAction {
  const id = `bootstrap-action:${input.kind}:${input.target ?? "none"}:${input.processId ?? "none"}`;
  return Object.freeze({
    id,
    ...input,
    args: Object.freeze([...input.args]),
    requiredCapabilities: Object.freeze([...input.requiredCapabilities].sort()),
    expectedCapabilities: Object.freeze([...input.expectedCapabilities].sort()),
  });
}

function compareActions(a: BootstrapAction, b: BootstrapAction): number {
  return a.order - b.order || a.id.localeCompare(b.id);
}

function actionSignature(value: BootstrapAction): string {
  return [value.id, value.estimatedRam, value.script ?? "", value.args.join(",")].join(":");
}

function freezePlanningResult(result: BootstrapPlanningResult): BootstrapPlanningResult {
  return Object.freeze({ ...result, errors: Object.freeze([...result.errors]) });
}

function issue(code: string, message: string): BootstrapIssue {
  return Object.freeze({ code, message });
}

function hashString(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
