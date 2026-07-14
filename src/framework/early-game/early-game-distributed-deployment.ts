import type { NS } from "@ns";
import type {
  EarlyGameCapabilityObservation,
  EarlyGameDeploymentPlan,
  EarlyGameExecutionResult,
  EarlyGameHostAllocation,
  EarlyGameManagedProcess,
  EarlyGameProcessAction,
  EarlyGameRuntimeProfile,
  EarlyGameSkippedHost,
  EarlyGameTargetResult,
} from "./early-game-runtime-model";

export interface EarlyGameDeploymentOptions {
  readonly managedMarker: string;
  readonly dryRun: boolean;
}

export function buildEarlyGameDeploymentPlan(
  observation: EarlyGameCapabilityObservation,
  profile: EarlyGameRuntimeProfile,
  targetResult: EarlyGameTargetResult,
  options: EarlyGameDeploymentOptions
): EarlyGameDeploymentPlan {
  const workerScript = profile.workerScript;
  const target = targetResult.selectedTarget;
  const workerRam = workerScript
    ? observation.scriptRam.find((entry) => entry.script === workerScript)?.ram ?? 0
    : 0;
  const workerArgs = workerScript && target
    ? Object.freeze([target, options.managedMarker, profile.targetMode] as (string | number | boolean)[])
    : Object.freeze([] as (string | number | boolean)[]);
  const eligibleHosts: EarlyGameHostAllocation[] = [];
  const skippedHosts: EarlyGameSkippedHost[] = [];

  if (!workerScript || !target || workerRam <= 0) {
    return freezePlan({
      id: createPlanId(observation.id, profile.id, target, workerScript, []),
      observationId: observation.id,
      profileId: profile.id,
      targetMode: profile.targetMode,
      target,
      workerScript,
      workerArgs,
      eligibleHosts,
      skippedHosts,
      totalThreads: 0,
      homeReserve: profile.homeReserve,
      processesKept: [],
      processesToStop: observation.managedProcesses.map((process) => stopAction(process, "No early-game worker is deployable for the active profile.")),
      deploymentsRequired: [],
      launchesRequired: [],
      fingerprint: "none",
      warnings: [],
      errors: ["No deployable worker/target pair is available."],
      explanation: "Early-game deployment cannot proceed without a worker script, target and positive worker RAM.",
    });
  }

  for (const server of [...observation.servers].sort((a, b) => sortHosts(a.hostname, b.hostname))) {
    if (!server.rooted || server.maxRam <= 0) {
      skippedHosts.push(Object.freeze({
        host: server.hostname,
        reason: !server.rooted ? "Host is not rooted." : "Host has no RAM.",
      }));
      continue;
    }

    const reserve = server.hostname === "home" ? profile.homeReserve : 0;
    const availableRam = Math.max(0, server.maxRam - server.usedRam - reserve);
    const threads = Math.floor(availableRam / workerRam);

    if (threads <= 0) {
      skippedHosts.push(Object.freeze({
        host: server.hostname,
        reason: `Available RAM ${availableRam}GB is below worker RAM ${workerRam}GB.`,
      }));
      continue;
    }

    eligibleHosts.push(Object.freeze({
      host: server.hostname,
      maxRam: server.maxRam,
      usedRam: server.usedRam,
      reserve,
      availableRam,
      threads,
      reason: `Host can run ${threads} thread(s) of ${workerScript}.`,
    }));
  }

  const desiredHosts = new Set(eligibleHosts.map((host) => host.host));
  const processesKept: EarlyGameManagedProcess[] = [];
  const processesToStop: EarlyGameProcessAction[] = [];
  const launchesRequired: EarlyGameProcessAction[] = [];
  const deploymentsRequired: { readonly host: string; readonly script: string; readonly reason: string }[] = [];

  for (const process of observation.managedProcesses) {
    const desired = eligibleHosts.find((host) => host.host === process.host) ?? null;
    const compatible = desired !== null &&
      process.filename === workerScript &&
      process.threads === desired.threads &&
      sameArgs(process.args, workerArgs);

    if (compatible) {
      processesKept.push(process);
    } else {
      processesToStop.push(stopAction(process, desiredHosts.has(process.host)
        ? "Managed worker args, script or thread count is stale."
        : "Managed worker host is no longer eligible."));
    }
  }

  for (const allocation of eligibleHosts) {
    const alreadyKept = processesKept.some((process) => process.host === allocation.host);
    if (alreadyKept) continue;

    const deployed = observation.deployedScripts.some((entry) =>
      entry.host === allocation.host && entry.script === workerScript
    );
    if (!deployed) {
      deploymentsRequired.push(Object.freeze({
        host: allocation.host,
        script: workerScript,
        reason: `${workerScript} is not deployed on ${allocation.host}.`,
      }));
    }

    launchesRequired.push(Object.freeze({
      host: allocation.host,
      pid: null,
      script: workerScript,
      threads: allocation.threads,
      args: workerArgs,
      reason: `Launch ${allocation.threads} managed early-game thread(s).`,
    }));
  }

  const fingerprint = createPlanFingerprint(profile.id, target, workerScript, workerArgs, eligibleHosts);

  return freezePlan({
    id: createPlanId(observation.id, profile.id, target, workerScript, eligibleHosts),
    observationId: observation.id,
    profileId: profile.id,
    targetMode: profile.targetMode,
    target,
    workerScript,
    workerArgs,
    eligibleHosts,
    skippedHosts,
    totalThreads: eligibleHosts.reduce((total, host) => total + host.threads, 0),
    homeReserve: profile.homeReserve,
    processesKept,
    processesToStop,
    deploymentsRequired,
    launchesRequired,
    fingerprint,
    warnings: [],
    errors: [],
    explanation: `Planned ${eligibleHosts.length} eligible host(s), ${launchesRequired.length} launch(es), ${processesToStop.length} stop(s).`,
  });
}

export class EarlyGameDistributedDeploymentExecutor {
  constructor(private readonly ns: NS) {}

  async execute(plan: EarlyGameDeploymentPlan, dryRun: boolean): Promise<EarlyGameExecutionResult> {
    const messages: string[] = [];
    let stopped = 0;
    let deployed = 0;
    let launched = 0;
    let failed = 0;

    if (dryRun) {
      return freezeExecution({
        stopped: plan.processesToStop.length,
        deployed: plan.deploymentsRequired.length,
        launched: plan.launchesRequired.reduce((total, launch) => total + launch.threads, 0),
        failed: 0,
        dryRun: true,
        messages: ["Dry-run: no early-game mutation executed."],
      });
    }

    for (const action of plan.processesToStop) {
      if (action.pid === null || this.ns.kill(action.pid)) {
        stopped++;
        messages.push(`Stopped ${action.script} on ${action.host}.`);
      } else {
        failed++;
        messages.push(`Failed to stop ${action.script} on ${action.host}.`);
      }
    }

    for (const deployment of plan.deploymentsRequired) {
      const copied = await this.ns.scp(deployment.script, deployment.host, "home");
      if (copied) {
        deployed++;
        messages.push(`Deployed ${deployment.script} to ${deployment.host}.`);
      } else {
        failed++;
        messages.push(`Failed to deploy ${deployment.script} to ${deployment.host}.`);
      }
    }

    for (const launch of plan.launchesRequired) {
      if (!this.ns.fileExists(launch.script, launch.host)) {
        failed++;
        messages.push(`Cannot launch ${launch.script} on ${launch.host}; script is missing.`);
        continue;
      }
      const pid = this.ns.exec(launch.script, launch.host, launch.threads, ...launch.args);
      if (pid > 0) {
        launched += launch.threads;
        messages.push(`Launched ${launch.script} x${launch.threads} on ${launch.host}.`);
      } else {
        failed++;
        messages.push(`Failed to launch ${launch.script} on ${launch.host}.`);
      }
    }

    return freezeExecution({ stopped, deployed, launched, failed, dryRun: false, messages });
  }
}

function stopAction(process: EarlyGameManagedProcess, reason: string): EarlyGameProcessAction {
  return Object.freeze({
    host: process.host,
    pid: process.pid,
    script: process.filename,
    threads: process.threads,
    args: process.args,
    reason,
  });
}

function sortHosts(a: string, b: string): number {
  if (a === "home") return 1;
  if (b === "home") return -1;
  return a.localeCompare(b);
}

function sameArgs(
  left: readonly (string | number | boolean)[],
  right: readonly (string | number | boolean)[]
): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function createPlanId(
  observationId: string,
  profileId: string,
  target: string | null,
  workerScript: string | null,
  hosts: readonly EarlyGameHostAllocation[]
): string {
  return `early-game-plan:${hashString(`${observationId}|${profileId}|${target ?? "none"}|${workerScript ?? "none"}|${hosts.map((host) => `${host.host}:${host.threads}`).join(",")}`)}`;
}

function createPlanFingerprint(
  profileId: string,
  target: string,
  workerScript: string,
  workerArgs: readonly (string | number | boolean)[],
  hosts: readonly EarlyGameHostAllocation[]
): string {
  return hashString([
    profileId,
    target,
    workerScript,
    JSON.stringify(workerArgs),
    ...hosts.map((host) => `${host.host}:${host.threads}:${host.reserve}`),
  ].join("|"));
}

function freezePlan(plan: EarlyGameDeploymentPlan): EarlyGameDeploymentPlan {
  return Object.freeze({
    ...plan,
    workerArgs: Object.freeze([...plan.workerArgs]),
    eligibleHosts: Object.freeze([...plan.eligibleHosts]),
    skippedHosts: Object.freeze([...plan.skippedHosts]),
    processesKept: Object.freeze([...plan.processesKept]),
    processesToStop: Object.freeze([...plan.processesToStop]),
    deploymentsRequired: Object.freeze([...plan.deploymentsRequired]),
    launchesRequired: Object.freeze([...plan.launchesRequired]),
    warnings: Object.freeze([...plan.warnings]),
    errors: Object.freeze([...plan.errors]),
  });
}

function freezeExecution(result: EarlyGameExecutionResult): EarlyGameExecutionResult {
  return Object.freeze({
    ...result,
    messages: Object.freeze([...result.messages]),
  });
}

function hashString(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
