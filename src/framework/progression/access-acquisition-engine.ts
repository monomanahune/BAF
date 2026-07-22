import type { NS, ProgramName } from "@ns";
import { AccessCapabilityRepository } from "./access-capability-repository";
import {
  ACCESS_PROGRAMS,
  TOR_ROUTER_COST,
  accessNetworkFingerprint,
  evaluateAccessExpansionCandidate,
  type AccessAcquisitionPlan,
  type AccessProgramObservation,
} from "./access-program";

export type AccessAcquisitionValidationStatus =
  | "valid"
  | "invalid-plan"
  | "stale"
  | "already-owned"
  | "price-changed"
  | "insufficient-funds"
  | "capability-unavailable"
  | "observation-failed"
  | "not-applicable";

export interface AccessAcquisitionValidation {
  readonly planId: string;
  readonly status: AccessAcquisitionValidationStatus;
  readonly valid: boolean;
  readonly validatedAt: number;
  readonly observedCost: number | null;
  readonly availableMoney: number;
  readonly reserve: number;
  readonly explanation: string;
}

export type AccessAcquisitionExecutionStatus =
  | "purchased"
  | "validation-failed"
  | "purchase-refused"
  | "verification-failed"
  | "capability-unavailable"
  | "failed";

export interface AccessAcquisitionResult {
  readonly planId: string;
  readonly status: AccessAcquisitionExecutionStatus;
  readonly validation: AccessAcquisitionValidation;
  readonly item: string;
  readonly purchaseAttempted: boolean;
  readonly purchaseReportedSuccess: boolean;
  readonly verifiedOwned: boolean;
  readonly actualSpend: number;
  readonly moneyBefore: number;
  readonly moneyAfter: number;
  readonly observationAfter: AccessProgramObservation | null;
  readonly explanation: string;
}

export interface AccessObservationSource {
  observe(options?: { readonly observedAt?: number }): AccessProgramObservation;
}

export interface AccessPurchaseGateway {
  purchaseTor(): boolean;
  purchaseProgram(program: string): boolean;
}

export interface AccessAcquisitionEngineOptions {
  readonly maximumPlanAgeMs: number;
  readonly now?: number;
}

export class AccessAcquisitionEngine {
  private readonly repository: AccessObservationSource;
  private readonly gateway: AccessPurchaseGateway;

  constructor(
    private readonly ns: NS,
    repository: AccessObservationSource = new AccessCapabilityRepository(ns),
    gateway: AccessPurchaseGateway = singularityGateway(ns)
  ) {
    this.repository = repository;
    this.gateway = gateway;
  }

  execute(plan: AccessAcquisitionPlan, options: AccessAcquisitionEngineOptions): AccessAcquisitionResult {
    const validatedAt = options.now ?? Date.now();
    let fresh: AccessProgramObservation;
    try {
      fresh = this.repository.observe({ observedAt: validatedAt });
    } catch (error) {
      const validation = validationResult(plan, "observation-failed", validatedAt, null, 0, `Immediate re-observation failed: ${message(error)}`);
      return executionResult(plan, "failed", validation, false, false, false, 0, 0, 0, null, validation.explanation);
    }

    const validation = validateAccessAcquisitionPlan(plan, fresh, {
      maximumPlanAgeMs: options.maximumPlanAgeMs,
      now: validatedAt,
    });
    if (!validation.valid) {
      return executionResult(
        plan,
        validation.status === "capability-unavailable" ? "capability-unavailable" : "validation-failed",
        validation,
        false,
        false,
        isOwned(fresh, plan),
        0,
        fresh.money,
        fresh.money,
        fresh,
        validation.explanation
      );
    }

    const moneyBefore = fresh.money;
    let reportedSuccess = false;
    try {
      reportedSuccess = plan.item.kind === "tor"
        ? this.gateway.purchaseTor()
        : this.gateway.purchaseProgram(plan.item.name);
    } catch (error) {
      return executionResult(plan, "failed", validation, true, false, false, 0, moneyBefore, this.safeMoney(moneyBefore), null, `Unexpected purchase error: ${message(error)}`);
    }

    let after: AccessProgramObservation;
    try {
      after = this.repository.observe({ observedAt: validatedAt + 1 });
    } catch (error) {
      return executionResult(plan, "verification-failed", validation, true, reportedSuccess, false, 0, moneyBefore, this.safeMoney(moneyBefore), null, `Post-purchase observation failed: ${message(error)}`);
    }
    const verifiedOwned = isOwned(after, plan);
    const actualSpend = Math.max(0, moneyBefore - after.money);
    if (!reportedSuccess) {
      return executionResult(plan, "purchase-refused", validation, true, false, verifiedOwned, actualSpend, moneyBefore, after.money, after, `${plan.item.name} purchase returned false; no retry was attempted.`);
    }
    if (!verifiedOwned) {
      return executionResult(plan, "verification-failed", validation, true, true, false, actualSpend, moneyBefore, after.money, after, `${plan.item.name} was reported purchased but is not present in the immediate observation.`);
    }
    return executionResult(plan, "purchased", validation, true, true, true, actualSpend, moneyBefore, after.money, after, `${plan.item.name} purchase succeeded and ownership was verified.`);
  }

  private safeMoney(fallback: number): number {
    try {
      return this.ns.getServerMoneyAvailable("home");
    } catch {
      return fallback;
    }
  }
}

export function validateAccessAcquisitionPlan(
  plan: AccessAcquisitionPlan,
  fresh: AccessProgramObservation,
  options: { readonly maximumPlanAgeMs: number; readonly now: number }
): AccessAcquisitionValidation {
  if (!plan.id || plan.cost <= 0 || !Number.isFinite(plan.cost) || plan.reserve < 0 || !Number.isFinite(plan.reserve)) {
    return validationResult(plan, "invalid-plan", options.now, null, fresh.money, "Plan identity, cost or reserve is invalid.");
  }
  if (options.now < plan.observedAt || options.now - plan.observedAt > options.maximumPlanAgeMs) {
    return validationResult(plan, "stale", options.now, observedCost(fresh, plan), fresh.money, `Plan age ${options.now - plan.observedAt}ms exceeds ${options.maximumPlanAgeMs}ms.`);
  }
  if (fresh.status === "failed") {
    return validationResult(plan, "observation-failed", options.now, null, fresh.money, "Immediate access observation failed.");
  }
  if (!fresh.singularityAvailable) {
    return validationResult(plan, "capability-unavailable", options.now, observedCost(fresh, plan), fresh.money, "Singularity acquisition is unavailable.");
  }
  if (isOwned(fresh, plan)) {
    return validationResult(plan, "already-owned", options.now, observedCost(fresh, plan), fresh.money, `${plan.item.name} was acquired after planning.`);
  }
  if (plan.item.kind === "tor" && (!fresh.purchaseTorAvailable || fresh.torOwned)) {
    return validationResult(plan, fresh.torOwned ? "already-owned" : "capability-unavailable", options.now, TOR_ROUTER_COST, fresh.money, "TOR acquisition is no longer applicable.");
  }
  if (plan.item.kind === "program" && (!fresh.torOwned || !fresh.purchaseProgramAvailable)) {
    return validationResult(plan, "capability-unavailable", options.now, observedCost(fresh, plan), fresh.money, "Program acquisition requires current TOR and purchaseProgram capability.");
  }

  const currentCost = observedCost(fresh, plan);
  if (currentCost === null) {
    return validationResult(plan, "observation-failed", options.now, null, fresh.money, "The exact current purchase price is unavailable.");
  }
  if (currentCost !== plan.cost) {
    return validationResult(plan, "price-changed", options.now, currentCost, fresh.money, `Observed cost changed from ${plan.cost} to ${currentCost}.`);
  }
  if (fresh.money - currentCost < plan.reserve) {
    return validationResult(plan, "insufficient-funds", options.now, currentCost, fresh.money, `Money ${fresh.money} minus cost ${currentCost} would violate reserve ${plan.reserve}.`);
  }
  if (!sameCapabilities(fresh, plan) || accessNetworkFingerprint(fresh.servers) !== plan.networkFingerprint) {
    return validationResult(plan, "stale", options.now, currentCost, fresh.money, "Owned capabilities or observed network facts changed after planning.");
  }

  const candidate = evaluateAccessExpansionCandidate(fresh, plan.item, currentCost, ACCESS_PROGRAMS);
  if (
    candidate.projectedUsableRamGain !== plan.projectedUsableRamGain ||
    candidate.projectedFreeRamGain !== plan.projectedFreeRamGain ||
    candidate.prerequisiteProjectedRamGain !== plan.prerequisiteProjectedRamGain ||
    hostnames(candidate.newlyRootableServers) !== hostnames(plan.newlyRootableServers) ||
    hostnames(candidate.prerequisiteForServers) !== hostnames(plan.prerequisiteForServers)
  ) {
    return validationResult(plan, "not-applicable", options.now, currentCost, fresh.money, "The exact planned root impact is no longer applicable.");
  }
  return validationResult(plan, "valid", options.now, currentCost, fresh.money, `Exact plan ${plan.id} remains applicable and preserves reserve ${plan.reserve}.`);
}

function observedCost(observation: AccessProgramObservation, plan: AccessAcquisitionPlan): number | null {
  if (plan.item.kind === "tor") return observation.torPrice;
  return observation.programs.find((program) => program.name === plan.item.name && program.status === "observed")?.price ?? null;
}

function sameCapabilities(observation: AccessProgramObservation, plan: AccessAcquisitionPlan): boolean {
  return observation.torOwned === plan.capabilitiesBefore.torOwned &&
    ACCESS_PROGRAMS.filter((program) => observation.ownedPrograms.includes(program)).join("|") === plan.capabilitiesBefore.ownedPrograms.join("|");
}

function isOwned(observation: AccessProgramObservation, plan: AccessAcquisitionPlan): boolean {
  return plan.item.kind === "tor"
    ? observation.torOwned
    : observation.ownedPrograms.includes(plan.item.name as typeof ACCESS_PROGRAMS[number]);
}

function singularityGateway(ns: NS): AccessPurchaseGateway {
  return Object.freeze({
    purchaseTor: () => ns.singularity.purchaseTor(),
    purchaseProgram: (program: string) => ns.singularity.purchaseProgram(program as ProgramName),
  });
}

function validationResult(
  plan: AccessAcquisitionPlan,
  status: AccessAcquisitionValidationStatus,
  validatedAt: number,
  cost: number | null,
  money: number,
  explanation: string
): AccessAcquisitionValidation {
  return Object.freeze({
    planId: plan.id,
    status,
    valid: status === "valid",
    validatedAt,
    observedCost: cost,
    availableMoney: money,
    reserve: plan.reserve,
    explanation,
  });
}

function executionResult(
  plan: AccessAcquisitionPlan,
  status: AccessAcquisitionExecutionStatus,
  validation: AccessAcquisitionValidation,
  purchaseAttempted: boolean,
  purchaseReportedSuccess: boolean,
  verifiedOwned: boolean,
  actualSpend: number,
  moneyBefore: number,
  moneyAfter: number,
  observationAfter: AccessProgramObservation | null,
  explanation: string
): AccessAcquisitionResult {
  return Object.freeze({
    planId: plan.id,
    status,
    validation,
    item: plan.item.name,
    purchaseAttempted,
    purchaseReportedSuccess,
    verifiedOwned,
    actualSpend,
    moneyBefore,
    moneyAfter,
    observationAfter,
    explanation,
  });
}

function hostnames(servers: readonly { readonly hostname: string }[]): string {
  return servers.map((server) => server.hostname).join("|");
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
