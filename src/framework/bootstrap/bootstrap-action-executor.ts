import type { NS } from "@ns";
import type {
  BootstrapAction,
  BootstrapActionResult,
  BootstrapConfiguration,
  BootstrapExecutionPlan,
  BootstrapHandoff,
  BootstrapHandoffExecutionResult,
  BootstrapIssue,
  BootstrapObservation,
} from "./bootstrap-model.js";

export interface BootstrapActionExecutionService {
  executePlan(plan: BootstrapExecutionPlan): Promise<readonly BootstrapActionResult[]>;
  executeHandoff(
    handoff: BootstrapHandoff,
    observeFresh: () => BootstrapObservation
  ): Promise<BootstrapHandoffExecutionResult>;
}

export class BootstrapActionExecutor implements BootstrapActionExecutionService {
  constructor(
    private readonly ns: NS,
    private readonly configuration: BootstrapConfiguration
  ) {}

  async executePlan(plan: BootstrapExecutionPlan): Promise<readonly BootstrapActionResult[]> {
    const results: BootstrapActionResult[] = [];
    for (const action of plan.actions) {
      results.push(await this.executeAction(action));
      if (results[results.length - 1]?.status === "failed") break;
    }
    return Object.freeze(results);
  }

  async executeHandoff(
    handoff: BootstrapHandoff,
    observeFresh: () => BootstrapObservation
  ): Promise<BootstrapHandoffExecutionResult> {
    const stoppedProcessIds: number[] = [];
    const errors: BootstrapIssue[] = [];

    if (this.isAutopilotActive(handoff.autopilotScript)) {
      return handoffExecutionResult({
        status: "already-active",
        handoff,
        stoppedProcessIds,
        autopilotPid: null,
        errors,
        explanation: "The full Autopilot is already active; no duplicate was launched.",
      });
    }

    for (const process of handoff.processesToStop) {
      const current = this.ns.ps(process.host).find((entry) => entry.pid === process.pid);
      if (!current) continue;
      const managed = current.filename === process.filename
        && current.args.some((argument) => String(argument) === this.configuration.managedProcessMarker);
      if (!managed) {
        errors.push(issue(
          "unmanaged-cleanup-target",
          `Refused to stop process ${process.pid}; it is not Bootstrap-managed.`,
          process.host
        ));
        continue;
      }
      if (!this.ns.kill(process.pid)) {
        errors.push(issue("bootstrap-process-stop-failed", `Failed to stop process ${process.pid}.`, process.host));
        continue;
      }
      stoppedProcessIds.push(process.pid);
    }

    if (errors.length > 0) {
      return handoffExecutionResult({
        status: "blocked",
        handoff,
        stoppedProcessIds,
        autopilotPid: null,
        errors,
        explanation: "Bootstrap cleanup did not complete safely; Autopilot was not launched.",
      });
    }

    const fresh = observeFresh();
    const bootstrapRam = fresh.bootstrapProcess?.host === "home"
      ? fresh.bootstrapProcess.ramUsage
      : null;
    const freeAfterReserve = fresh.homeFreeRam === null || bootstrapRam === null
      ? null
      : Math.max(0, fresh.homeFreeRam + bootstrapRam - handoff.preservedHomeReserve);
    const dependenciesReady = fresh.autopilotDependencies.every((dependency) => dependency.status === "available");
    const scriptReady = fresh.scriptRam.find((entry) => entry.script === handoff.autopilotScript)?.status === "available";

    if (freeAfterReserve === null
      || freeAfterReserve < handoff.requiredRam
      || !dependenciesReady
      || !scriptReady) {
      errors.push(issue(
        "handoff-revalidation-failed",
        `After cleanup, available RAM is ${freeAfterReserve ?? "unknown"} GB for ${handoff.requiredRam} GB required; script/dependencies ready=${scriptReady}/${dependenciesReady}.`
      ));
      return handoffExecutionResult({
        status: "blocked",
        handoff,
        stoppedProcessIds,
        autopilotPid: null,
        errors,
        explanation: "Fresh post-cleanup validation blocked the Autopilot launch.",
      });
    }

    if (this.isAutopilotActive(handoff.autopilotScript)) {
      return handoffExecutionResult({
        status: "already-active",
        handoff,
        stoppedProcessIds,
        autopilotPid: null,
        errors: [],
        explanation: "The full Autopilot became active during handoff; no duplicate was launched.",
      });
    }

    try {
      this.ns.spawn(
        handoff.autopilotScript,
        { threads: 1, spawnDelay: 0 },
        ...handoff.autopilotArgs
      );
    } catch (error) {
      errors.push(issue("autopilot-launch-failed", `Failed to atomically replace Bootstrap with ${handoff.autopilotScript}.`));
      return handoffExecutionResult({
        status: "launch-failed",
        handoff,
        stoppedProcessIds,
        autopilotPid: null,
        errors,
        explanation: `Autopilot replacement failed; Bootstrap ownership remains active. ${error instanceof Error ? error.message : String(error)}`,
      });
    }

    return handoffExecutionResult({
      status: "completed",
      handoff,
      stoppedProcessIds,
      autopilotPid: null,
      errors: [],
      explanation: `Atomically replacing Bootstrap with ${handoff.autopilotScript}; zero-delay spawn releases Bootstrap RAM before launch.`,
    });
  }

  private async executeAction(action: BootstrapAction): Promise<BootstrapActionResult> {
    try {
      switch (action.kind) {
        case "discover-network":
          return actionResult(action, "completed", action.expectedCapabilities, "Observation retry is delegated to the next fresh Bootstrap observation.");
        case "root-available-servers":
          return this.executeRoot(action);
        case "deploy-lightweight-worker":
          return await this.executeDeploy(action);
        case "start-lightweight-worker":
          return this.executeWorker(action);
        case "stop-bootstrap-process":
          return actionResult(action, "skipped", [], "Cleanup is deferred until fresh handoff readiness has been validated.");
        case "prepare-handoff":
          return actionResult(action, "completed", [], "Handoff preparation is advisory until fresh readiness validation.");
        case "launch-autopilot":
          return actionResult(action, "failed", [], "Autopilot launch is allowed only through executeHandoff().");
      }
    } catch (error) {
      return actionResult(
        action,
        "failed",
        [],
        `Bootstrap action failed: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  private executeRoot(action: BootstrapAction): BootstrapActionResult {
    const target = action.target;
    if (!target) return actionResult(action, "failed", [], "Root action has no target.");
    if (this.ns.hasRootAccess(target)) {
      return actionResult(action, "skipped", [], `${target} already has root access.`);
    }
    for (const argument of action.args) {
      const program = String(argument);
      if (!this.ns.fileExists(program, "home")) {
        return actionResult(action, "failed", [], `Required port program ${program} is no longer available.`);
      }
      runPortProgram(this.ns, program, target);
    }
    const rooted = this.ns.nuke(target) && this.ns.hasRootAccess(target);
    return rooted
      ? actionResult(action, "completed", action.expectedCapabilities, `Rooted ${target}.`)
      : actionResult(action, "failed", [], `NUKE did not produce root access on ${target}.`);
  }

  private async executeDeploy(action: BootstrapAction): Promise<BootstrapActionResult> {
    if (!action.target || !action.script) {
      return actionResult(action, "failed", [], "Worker deployment action is incomplete.");
    }
    if (this.ns.fileExists(action.script, action.target)) {
      return actionResult(action, "skipped", [], `${action.script} is already deployed on ${action.target}.`);
    }
    const copied = await this.ns.scp(action.script, action.target, "home");
    return copied
      ? actionResult(action, "completed", action.expectedCapabilities, `Deployed ${action.script} to ${action.target}.`)
      : actionResult(action, "failed", [], `Failed to deploy ${action.script} to ${action.target}.`);
  }

  private executeWorker(action: BootstrapAction): BootstrapActionResult {
    if (!action.target || !action.script) {
      return actionResult(action, "failed", [], "Worker launch action is incomplete.");
    }
    const existing = this.ns.ps(action.target).some((process) =>
      process.filename === action.script
      && process.args.some((argument) => String(argument) === this.configuration.managedProcessMarker)
    );
    if (existing) {
      return actionResult(action, "skipped", [], `A Bootstrap-managed worker is already active on ${action.target}.`);
    }
    if (!this.ns.fileExists(action.script, action.target)) {
      return actionResult(action, "failed", [], `${action.script} is not deployed on ${action.target}.`);
    }
    const pid = this.ns.exec(action.script, action.target, action.threads, ...action.args);
    return pid > 0
      ? actionResult(action, "completed", action.expectedCapabilities, `Started Bootstrap worker pid ${pid} on ${action.target}.`)
      : actionResult(action, "failed", [], `Failed to start ${action.script} on ${action.target}.`);
  }

  private isAutopilotActive(script: string): boolean {
    return this.ns.ps("home").some((process) => process.filename === script);
  }
}

function runPortProgram(ns: NS, program: string, target: string): void {
  switch (program) {
    case "BruteSSH.exe": ns.brutessh(target); return;
    case "FTPCrack.exe": ns.ftpcrack(target); return;
    case "relaySMTP.exe": ns.relaysmtp(target); return;
    case "HTTPWorm.exe": ns.httpworm(target); return;
    case "SQLInject.exe": ns.sqlinject(target); return;
    default: throw new Error(`Unsupported explicit port program ${program}.`);
  }
}

function actionResult(
  action: BootstrapAction,
  status: BootstrapActionResult["status"],
  changedCapabilities: readonly BootstrapActionResult["changedCapabilities"][number][],
  message: string
): BootstrapActionResult {
  return Object.freeze({
    action,
    status,
    changedCapabilities: Object.freeze([...changedCapabilities].sort()),
    message,
  });
}

function handoffExecutionResult(
  value: BootstrapHandoffExecutionResult
): BootstrapHandoffExecutionResult {
  return Object.freeze({
    ...value,
    stoppedProcessIds: Object.freeze([...value.stoppedProcessIds].sort((a, b) => a - b)),
    errors: Object.freeze([...value.errors]),
  });
}

function issue(code: string, message: string, subject?: string): BootstrapIssue {
  return Object.freeze({ code, message, subject });
}
