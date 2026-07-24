import type { NS } from "@ns";
import { runRootExpansion, type RootExpansionResult } from "../engines/root-engine";
import { AccessCapabilityRepository } from "../progression/access-capability-repository";
import {
  AccessAcquisitionEngine,
  type AccessAcquisitionResult,
  type AccessObservationSource,
} from "../progression/access-acquisition-engine";
import {
  ACCESS_PROGRAMS,
  planAccessPrograms,
  type AccessProgramObservation,
  type AccessProgramPlan,
} from "../progression/access-program";
import {
  FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION,
  type AccessAcquisitionConfiguration,
} from "../progression/functional-recovery-config";

export type AccessAcquisitionCycleStatus =
  | "acquired"
  | "root-partial"
  | "waiting"
  | "nothing-to-do"
  | "cooldown-active"
  | "disabled"
  | "acquisition-failed"
  | "failed";

export interface AccessAcquisitionCycleResult {
  readonly id: string;
  readonly status: AccessAcquisitionCycleStatus;
  readonly observedAt: number;
  readonly observation: AccessProgramObservation;
  readonly planning: AccessProgramPlan;
  readonly acquisition: AccessAcquisitionResult | null;
  readonly rootExpansion: RootExpansionResult | null;
  readonly observationAfterRoot: AccessProgramObservation | null;
  readonly purchaseAttempts: number;
  readonly newRootedHostCount: number;
  readonly newUsableRam: number;
  readonly errors: readonly string[];
  readonly explanation: string;
}

export interface AccessAcquisitionExecutionSource {
  execute: AccessAcquisitionEngine["execute"];
}

export class AccessAcquisitionManager {
  private lastAttemptAt: number | null = null;

  constructor(
    private readonly ns: NS,
    private readonly configuration: AccessAcquisitionConfiguration = FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION,
    private readonly repository: AccessObservationSource = new AccessCapabilityRepository(ns),
    private readonly engine: AccessAcquisitionExecutionSource = new AccessAcquisitionEngine(ns, repository),
    private readonly root: () => RootExpansionResult = () => runRootExpansion(ns),
    private readonly now: () => number = () => Date.now()
  ) {}

  runCycle(): AccessAcquisitionCycleResult {
    const observedAt = this.now();
    let observation: AccessProgramObservation;
    try {
      observation = this.repository.observe({ observedAt });
    } catch (error) {
      const fallback = failedObservation(observedAt, message(error));
      const planning = planAccessPrograms(fallback, this.configuration.financialReserve);
      return cycleResult("failed", fallback, planning, null, null, null, 0, [`Access observation failed: ${message(error)}`], "Access cycle failed during observation; tactical execution remains unaffected.");
    }

    const planning = planAccessPrograms(observation, this.configuration.financialReserve, ACCESS_PROGRAMS, {
      maximumPurchaseCost: this.configuration.maximumPurchaseCost,
      allowPrerequisiteBridge: true,
    });

    if (!this.configuration.automaticPurchaseEnabled) {
      return cycleResult("disabled", observation, planning, null, null, null, 0, [], "Automatic access acquisition is disabled; observation and planning remain active.");
    }
    if (!planning.acquisition || planning.status !== "planned") {
      const nothing = planning.status === "nothing-missing" || planning.status === "no-measurable-root-expansion";
      return cycleResult(nothing ? "nothing-to-do" : "waiting", observation, planning, null, null, null, 0, [...observation.errors, ...planning.blockers], planning.explanation);
    }
    if (this.lastAttemptAt !== null && observedAt - this.lastAttemptAt < this.configuration.attemptCooldownMs) {
      return cycleResult("cooldown-active", observation, planning, null, null, null, 0, [], `A complete observation was taken, but acquisition cooldown remains active for ${this.configuration.attemptCooldownMs - (observedAt - this.lastAttemptAt)}ms.`);
    }

    this.lastAttemptAt = observedAt;
    let acquisition: AccessAcquisitionResult;
    try {
      acquisition = this.engine.execute(planning.acquisition, {
        maximumPlanAgeMs: this.configuration.maximumPlanAgeMs,
        now: this.now(),
      });
    } catch (error) {
      return cycleResult("acquisition-failed", observation, planning, null, null, null, 1, [message(error)], "Access mutation failed unexpectedly; no retry was attempted and tactical execution remains unaffected.");
    }
    if (acquisition.status !== "purchased") {
      return cycleResult("acquisition-failed", observation, planning, acquisition, null, null, acquisition.purchaseAttempted ? 1 : 0, [acquisition.explanation], acquisition.explanation);
    }

    let rootExpansion: RootExpansionResult;
    try {
      rootExpansion = this.root();
    } catch (error) {
      return cycleResult("root-partial", observation, planning, acquisition, null, null, 1, [`Root expansion failed: ${message(error)}`], "Purchase succeeded, but RootEngine failed; the next full access cycle may recover without repeating the purchase.");
    }

    let observationAfterRoot: AccessProgramObservation | null = null;
    const errors = rootExpansion.failures.map((failure) => `${failure.hostname}: ${failure.reason}`);
    try {
      observationAfterRoot = this.repository.observe({ observedAt: this.now() });
    } catch (error) {
      errors.push(`Post-root observation failed: ${message(error)}`);
    }
    if (observationAfterRoot && observationAfterRoot.status !== "complete") {
      errors.push(`Post-root observation is ${observationAfterRoot.status}; a complete observation is still required.`);
    }
    const postRootObservationComplete = observationAfterRoot?.status === "complete";
    return cycleResult(
      rootExpansion.failures.length > 0 || !postRootObservationComplete ? "root-partial" : "acquired",
      observation,
      planning,
      acquisition,
      rootExpansion,
      observationAfterRoot,
      1,
      errors,
      `${acquisition.explanation} ${rootExpansion.explanation} ${
        postRootObservationComplete
          ? "Tactical allocation will consume the refreshed rooted-host set on its next normal cycle."
          : "Post-root evidence remains incomplete; tactical execution continues and the next access cycle will re-observe."
      }`
    );
  }
}

function cycleResult(
  status: AccessAcquisitionCycleStatus,
  observation: AccessProgramObservation,
  planning: AccessProgramPlan,
  acquisition: AccessAcquisitionResult | null,
  rootExpansion: RootExpansionResult | null,
  observationAfterRoot: AccessProgramObservation | null,
  purchaseAttempts: number,
  errors: readonly string[],
  explanation: string
): AccessAcquisitionCycleResult {
  return Object.freeze({
    id: `access-cycle:${observation.observedAt}:${planning.id}:${status}`,
    status,
    observedAt: observation.observedAt,
    observation,
    planning,
    acquisition,
    rootExpansion,
    observationAfterRoot,
    purchaseAttempts,
    newRootedHostCount: rootExpansion?.newRootedHostCount ?? 0,
    newUsableRam: rootExpansion?.newUsableRam ?? 0,
    errors: Object.freeze([...errors]),
    explanation,
  });
}

function failedObservation(observedAt: number, error: string): AccessProgramObservation {
  return Object.freeze({
    id: `access-observation:${observedAt}:failed`,
    observedAt,
    status: "failed",
    torOwned: false,
    torStatus: "failed",
    torPrice: 200_000,
    ownedPrograms: Object.freeze([]),
    availablePrograms: Object.freeze([]),
    programs: Object.freeze([]),
    servers: Object.freeze([]),
    money: 0,
    singularityAvailable: false,
    purchaseTorAvailable: false,
    purchaseProgramAvailable: false,
    warnings: Object.freeze([]),
    errors: Object.freeze([error]),
  });
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
