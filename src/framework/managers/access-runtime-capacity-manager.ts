import type { NS } from "@ns";
import {
  executePurchasedServerPlan,
  type PurchasedServerExecutionResult,
} from "../infrastructure/purchased-server-executor";
import {
  planAccessRuntimeCapacity,
  sameAccessRuntimeCapacityPlan,
  type AccessRuntimeCapacityObservation,
  type AccessRuntimeCapacityPlan,
  type AccessRuntimeCapacityPolicy,
} from "../progression/access-runtime-capacity";
import { AccessRuntimeCapacityRepository } from "../progression/access-runtime-capacity-repository";

export interface AccessRuntimeCapacityManagerConfiguration extends AccessRuntimeCapacityPolicy {
  readonly observationIntervalMs: number;
  readonly attemptCooldownMs: number;
  readonly maximumPlanAgeMs: number;
}

export type AccessRuntimeCapacityCycleStatus =
  | AccessRuntimeCapacityPlan["status"]
  | "cooldown-active"
  | "plan-stale"
  | "acquired"
  | "purchase-failed";

export interface AccessRuntimeCapacityCycleResult {
  readonly status: AccessRuntimeCapacityCycleStatus;
  readonly observation: AccessRuntimeCapacityObservation;
  readonly validationObservation: AccessRuntimeCapacityObservation | null;
  readonly plan: AccessRuntimeCapacityPlan;
  readonly validationStatus: "not-attempted" | "valid" | "stale";
  readonly execution: PurchasedServerExecutionResult | null;
  readonly purchaseAttempts: number;
  readonly acquiredHostname: string | null;
  readonly acquiredRam: number;
  readonly errors: readonly string[];
}

type PurchasedServerExecutor = typeof executePurchasedServerPlan;

export class AccessRuntimeCapacityManager {
  private lastAttemptAt: number | null = null;

  public constructor(
    private readonly ns: NS,
    private readonly script: string,
    private readonly homeReservedRam: number,
    private readonly configuration: AccessRuntimeCapacityManagerConfiguration,
    private readonly repository = new AccessRuntimeCapacityRepository(ns),
    private readonly executor: PurchasedServerExecutor = executePurchasedServerPlan,
    private readonly now: () => number = () => Date.now()
  ) {}

  public runCycle(): AccessRuntimeCapacityCycleResult {
    const observation = this.repository.observe(this.script, this.homeReservedRam, this.now());
    const plan = planAccessRuntimeCapacity(observation, this.configuration);

    if (plan.status !== "purchase-planned") {
      return cycleResult(plan.status, observation, plan);
    }
    if (this.lastAttemptAt !== null && this.now() - this.lastAttemptAt < this.configuration.attemptCooldownMs) {
      return cycleResult("cooldown-active", observation, plan);
    }

    const validationObservation = this.repository.observe(this.script, this.homeReservedRam, this.now());
    const validationPlan = planAccessRuntimeCapacity(validationObservation, this.configuration);
    const planIsFresh = this.now() - plan.plannedAt <= this.configuration.maximumPlanAgeMs;
    if (!planIsFresh || !sameAccessRuntimeCapacityPlan(plan, validationPlan)) {
      return Object.freeze({
        ...cycleResult("plan-stale", observation, plan),
        validationObservation,
        validationStatus: "stale" as const,
        errors: Object.freeze([
          !planIsFresh
            ? `Capacity plan age exceeded ${this.configuration.maximumPlanAgeMs}ms.`
            : `Capacity plan changed before mutation: ${validationPlan.reason}`,
        ]),
      });
    }

    this.lastAttemptAt = this.now();
    const infrastructurePlan = plan.infrastructurePlan;
    if (!infrastructurePlan || !plan.hostnamePrefix || !plan.projectedHostname) {
      return Object.freeze({
        ...cycleResult("plan-stale", observation, plan),
        validationObservation,
        validationStatus: "stale" as const,
        errors: Object.freeze(["Validated capacity plan has no executable one-server action."]),
      });
    }

    let execution: PurchasedServerExecutionResult;
    try {
      execution = this.executor(this.ns, infrastructurePlan, {
        dryRun: false,
        hostnamePrefix: plan.hostnamePrefix,
        abortOnFirstFailure: true,
        reserve: plan.reserve,
      });
    } catch (error) {
      return Object.freeze({
        ...cycleResult("purchase-failed", observation, plan),
        validationObservation,
        validationStatus: "valid" as const,
        purchaseAttempts: 1,
        errors: Object.freeze([`Purchased-server executor failed unexpectedly: ${message(error)}`]),
      });
    }

    const acquiredHostname = execution.createdServers[0] ?? null;
    const verified = execution.status === "completed" &&
      execution.actionsRequested === 1 &&
      execution.actionsSucceeded === 1 &&
      acquiredHostname === plan.projectedHostname &&
      this.ns.serverExists(acquiredHostname) &&
      this.ns.getServerMaxRam(acquiredHostname) === plan.targetRam;

    return Object.freeze({
      status: verified ? "acquired" : "purchase-failed",
      observation,
      validationObservation,
      plan,
      validationStatus: "valid",
      execution,
      purchaseAttempts: 1,
      acquiredHostname: verified ? acquiredHostname : null,
      acquiredRam: verified ? plan.targetRam : 0,
      errors: Object.freeze(verified ? [] : execution.errors.length > 0
        ? [...execution.errors]
        : ["Purchased server result did not match the immutable capacity plan."]),
    });
  }
}

function cycleResult(
  status: AccessRuntimeCapacityCycleStatus,
  observation: AccessRuntimeCapacityObservation,
  plan: AccessRuntimeCapacityPlan
): AccessRuntimeCapacityCycleResult {
  return Object.freeze({
    status,
    observation,
    validationObservation: null,
    plan,
    validationStatus: "not-attempted",
    execution: null,
    purchaseAttempts: 0,
    acquiredHostname: null,
    acquiredRam: 0,
    errors: Object.freeze([...observation.errors]),
  });
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
