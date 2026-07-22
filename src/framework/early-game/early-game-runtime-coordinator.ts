import type { NS } from "@ns";
import { runRootEngine } from "../engines/root-engine";
import { EarlyGameCapabilityObserver } from "./early-game-capability-observer";
import type { EarlyGameCapabilityObserverOptions } from "./early-game-capability-observer";
import {
  buildEarlyGameDeploymentPlan,
  EarlyGameDistributedDeploymentExecutor,
} from "./early-game-distributed-deployment";
import type {
  EarlyGameExecutionResult,
  EarlyGameRuntimeConfiguration,
  EarlyGameRuntimeCycleResult,
} from "./early-game-runtime-model";
import { createDefaultEarlyGameRuntimeConfiguration } from "./early-game-runtime-model";
import { EarlyGameRuntimeProfileResolver } from "./early-game-runtime-profile-resolver";
import { EarlyGameTargetPolicy } from "./early-game-target-policy";

export interface EarlyGameRuntimeCoordinatorOptions {
  readonly dryRun?: boolean;
  readonly richerTacticalRuntimeAvailable?: boolean;
}

export interface EarlyGameObservationSource {
  observe(options: EarlyGameCapabilityObserverOptions): ReturnType<EarlyGameCapabilityObserver["observe"]>;
}

export class EarlyGameRuntimeCoordinator {
  private normalRuntimeReached = false;

  constructor(
    private readonly ns: NS,
    private readonly configuration: EarlyGameRuntimeConfiguration = createDefaultEarlyGameRuntimeConfiguration(),
    private readonly observer: EarlyGameObservationSource = new EarlyGameCapabilityObserver(ns),
    private readonly resolver = new EarlyGameRuntimeProfileResolver(),
    private readonly targetPolicy = new EarlyGameTargetPolicy(ns),
    private readonly deploymentExecutor = new EarlyGameDistributedDeploymentExecutor(ns),
    private readonly now: () => number = () => Date.now()
  ) {}

  async runIfEarlyGame(options: EarlyGameRuntimeCoordinatorOptions = {}): Promise<EarlyGameRuntimeCycleResult> {
    const startedAt = this.now();

    if (!this.configuration.enabled || this.normalRuntimeReached) {
      const observation = this.observe(startedAt);
      return freezeCycle({
        id: `early-game-cycle:disabled:${startedAt}`,
        status: "normal-runtime-reached",
        observation,
        profileResolution: this.resolver.resolve(observation, this.configuration.profiles),
        targetResult: null,
        deploymentPlan: null,
        executionResult: null,
        rootedCount: 0,
        warnings: [],
        errors: [],
        explanation: this.configuration.enabled
          ? "Early-game runtime already reached normal-runtime and is abstaining."
          : "Early-game runtime is disabled.",
      });
    }

    try {
      const initialObservation = this.observe(startedAt);
      if (options.richerTacticalRuntimeAvailable === true) {
        const cleanup = await this.cleanupManagedWorkers(initialObservation, options.dryRun ?? this.configuration.dryRun);
        this.normalRuntimeReached = cleanup.failed === 0;
        return freezeCycle({
          id: `early-game-cycle:capability-handoff:${startedAt}`,
          status: cleanup.failed === 0 ? "normal-runtime-reached" : "failed",
          observation: initialObservation,
          profileResolution: this.resolver.resolve(initialObservation, this.configuration.profiles),
          targetResult: null,
          deploymentPlan: null,
          executionResult: cleanup,
          rootedCount: 0,
          warnings: initialObservation.warnings,
          errors: cleanup.failed === 0 ? initialObservation.errors : [...initialObservation.errors, ...cleanup.messages],
          explanation: cleanup.failed === 0
            ? "A measured richer tactical capability is affordable; early-game fallback workers are cleaned up and normal tactical orchestration takes control."
            : "Richer tactical capability is available, but early-game worker cleanup failed.",
        });
      }
      const rootedCount = options.dryRun || this.configuration.dryRun ? 0 : runRootEngine(this.ns);
      const observation = rootedCount > 0 ? this.observe(this.now()) : initialObservation;
      const profileResolution = this.resolver.resolve(observation, this.configuration.profiles);

      if (profileResolution.status === "normal-runtime") {
        const cleanup = await this.cleanupManagedWorkers(observation, options.dryRun ?? this.configuration.dryRun);
        this.normalRuntimeReached = cleanup.failed === 0;
        return freezeCycle({
          id: `early-game-cycle:normal:${startedAt}`,
          status: "normal-runtime-reached",
          observation,
          profileResolution,
          targetResult: null,
          deploymentPlan: null,
          executionResult: cleanup,
          rootedCount,
          warnings: observation.warnings,
          errors: observation.errors,
          explanation: "Normal runtime profile is reached; early-game workers are cleaned up and coordinator abstains.",
        });
      }

      if (profileResolution.status !== "selected" || !profileResolution.selectedProfile) {
        return freezeCycle({
          id: `early-game-cycle:${profileResolution.status}:${startedAt}`,
          status: profileResolution.status === "ambiguous" ? "invalid" : "blocked",
          observation,
          profileResolution,
          targetResult: null,
          deploymentPlan: null,
          executionResult: null,
          rootedCount,
          warnings: [...observation.warnings, ...profileResolution.warnings],
          errors: [...observation.errors, ...profileResolution.errors],
          explanation: profileResolution.explanation,
        });
      }

      const profile = profileResolution.selectedProfile;
      const targetResult = this.targetPolicy.select(observation, {
        mode: profile.targetMode,
        currentTarget: observation.currentTarget,
        minimumImprovementRatio: profile.minimumTargetImprovementRatio,
      });

      if (!targetResult.selectedTarget) {
        return freezeCycle({
          id: `early-game-cycle:no-target:${startedAt}`,
          status: "blocked",
          observation,
          profileResolution,
          targetResult,
          deploymentPlan: null,
          executionResult: null,
          rootedCount,
          warnings: [...observation.warnings, ...targetResult.warnings],
          errors: [...observation.errors, ...targetResult.errors],
          explanation: targetResult.explanation,
        });
      }

      const deploymentPlan = buildEarlyGameDeploymentPlan(
        observation,
        profile,
        targetResult,
        {
          managedMarker: this.configuration.managedMarker,
          dryRun: options.dryRun ?? this.configuration.dryRun,
        }
      );

      if (deploymentPlan.errors.length > 0 || deploymentPlan.totalThreads <= 0) {
        return freezeCycle({
          id: `early-game-cycle:no-deployment:${startedAt}`,
          status: "blocked",
          observation,
          profileResolution,
          targetResult,
          deploymentPlan,
          executionResult: null,
          rootedCount,
          warnings: [...observation.warnings, ...deploymentPlan.warnings],
          errors: [...observation.errors, ...deploymentPlan.errors],
          explanation: deploymentPlan.explanation,
        });
      }

      const executionResult = await this.deploymentExecutor.execute(
        deploymentPlan,
        options.dryRun ?? this.configuration.dryRun
      );
      const changed = rootedCount > 0 ||
        executionResult.stopped > 0 ||
        executionResult.deployed > 0 ||
        executionResult.launched > 0;

      return freezeCycle({
        id: `early-game-cycle:${profile.id}:${startedAt}`,
        status: executionResult.failed > 0 ? "failed" : changed ? "progressed" : "stable",
        observation,
        profileResolution,
        targetResult,
        deploymentPlan,
        executionResult,
        rootedCount,
        warnings: [...observation.warnings, ...deploymentPlan.warnings],
        errors: executionResult.failed > 0 ? [...observation.errors, ...deploymentPlan.errors, ...executionResult.messages] : [...observation.errors, ...deploymentPlan.errors],
        explanation: executionResult.failed > 0
          ? "Early-game deployment encountered failures; tactical loop continues."
          : deploymentPlan.explanation,
      });
    } catch (error) {
      const observation = this.observe(startedAt);
      const message = error instanceof Error ? error.message : String(error);
      return freezeCycle({
        id: `early-game-cycle:failed:${startedAt}`,
        status: "failed",
        observation,
        profileResolution: this.resolver.resolve(observation, this.configuration.profiles),
        targetResult: null,
        deploymentPlan: null,
        executionResult: null,
        rootedCount: 0,
        warnings: observation.warnings,
        errors: [...observation.errors, message],
        explanation: `Early-game runtime coordinator failed: ${message}`,
      });
    }
  }

  private observe(observedAt: number) {
    return this.observer.observe({
      homeReserve: this.configuration.homeReserve,
      managedMarker: this.configuration.managedMarker,
      workerScripts: this.configuration.managedScripts,
      normalRuntimeScripts: [
        "autopilot-v2.js",
        "loop.js",
        "farm-xp.js",
        "share-ram-loop.js",
        "hack-once.js",
        "grow-once.js",
        "weaken-once.js",
      ],
      observedAt,
    });
  }

  private async cleanupManagedWorkers(
    observation: ReturnType<EarlyGameRuntimeCoordinator["observe"]>,
    dryRun: boolean
  ): Promise<EarlyGameExecutionResult> {
    if (dryRun) {
      return Object.freeze({
        stopped: observation.managedProcesses.length,
        deployed: 0,
        launched: 0,
        failed: 0,
        dryRun: true,
        messages: Object.freeze(["Dry-run cleanup for normal-runtime transition."]),
      });
    }

    let stopped = 0;
    let failed = 0;
    const messages: string[] = [];
    for (const process of observation.managedProcesses) {
      if (this.ns.kill(process.pid)) {
        stopped++;
        messages.push(`Stopped early-game worker ${process.pid} on ${process.host}.`);
      } else {
        failed++;
        messages.push(`Failed to stop early-game worker ${process.pid} on ${process.host}.`);
      }
    }

    return Object.freeze({
      stopped,
      deployed: 0,
      launched: 0,
      failed,
      dryRun: false,
      messages: Object.freeze(messages),
    });
  }
}

function freezeCycle(result: EarlyGameRuntimeCycleResult): EarlyGameRuntimeCycleResult {
  return Object.freeze({
    ...result,
    warnings: Object.freeze([...result.warnings]),
    errors: Object.freeze([...result.errors]),
  });
}
