import type { NS, ProgramName } from "@ns";

export const ACCESS_PROGRAMS: readonly string[] = Object.freeze([
  "BruteSSH.exe",
  "FTPCrack.exe",
  "relaySMTP.exe",
  "HTTPWorm.exe",
  "SQLInject.exe",
]);

export interface AccessProgramObservation {
  readonly observedAt: number;
  readonly torOwned: boolean;
  readonly ownedPrograms: readonly string[];
  readonly availablePrograms: readonly { readonly name: string; readonly price: number }[];
  readonly money: number;
  readonly singularityAvailable: boolean;
  readonly warnings: readonly string[];
}

export interface AccessProgramPurchase {
  readonly kind: "tor" | "program";
  readonly name: string;
  readonly price: number;
  readonly portsUnlockedAfterPurchase: number;
  readonly explanation: string;
}

export interface AccessProgramPlan {
  readonly id: string;
  readonly observedAt: number;
  readonly reserve: number;
  readonly spendableMoney: number;
  readonly purchases: readonly AccessProgramPurchase[];
  readonly blockers: readonly string[];
  readonly explanation: string;
}

export interface AccessProgramExecutionResult {
  readonly planId: string;
  readonly status: "completed" | "partial" | "blocked" | "failed";
  readonly completed: readonly string[];
  readonly failed: readonly string[];
  readonly spent: number;
  readonly explanation: string;
}

const TOR_COST = 200_000;

export function observeAccessPrograms(ns: NS, observedAt = Date.now()): AccessProgramObservation {
  const singularity = (ns as unknown as { singularity?: Partial<NS["singularity"]> }).singularity;
  const singularityAvailable = Boolean(
    singularity &&
    typeof singularity.purchaseTor === "function" &&
    typeof singularity.purchaseProgram === "function" &&
    typeof singularity.getDarkwebPrograms === "function" &&
    typeof singularity.getDarkwebProgramCost === "function"
  );
  const torOwned = ns.scan("home").includes("darkweb");
  const ownedPrograms = ACCESS_PROGRAMS.filter((program) => ns.fileExists(program, "home"));
  const warnings: string[] = [];
  let availablePrograms: { name: string; price: number }[] = [];

  if (singularityAvailable && torOwned) {
    try {
      const darkwebPrograms = singularity?.getDarkwebPrograms?.() ?? [];
      availablePrograms = darkwebPrograms
        .map((program) => ({
          name: String(program),
          price: singularity?.getDarkwebProgramCost?.(program) ?? Infinity,
        }))
        .filter((program) => ACCESS_PROGRAMS.includes(program.name))
        .sort((a, b) => ACCESS_PROGRAMS.indexOf(a.name) - ACCESS_PROGRAMS.indexOf(b.name));
    } catch (error) {
      warnings.push(`Dark Web program observation failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return Object.freeze({
    observedAt,
    torOwned,
    ownedPrograms: Object.freeze(ownedPrograms),
    availablePrograms: Object.freeze(availablePrograms.map((program) => Object.freeze(program))),
    money: ns.getServerMoneyAvailable("home"),
    singularityAvailable,
    warnings: Object.freeze(warnings),
  });
}

export function planAccessPrograms(
  observation: AccessProgramObservation,
  reserve: number,
  requiredPrograms: readonly string[] = ACCESS_PROGRAMS
): AccessProgramPlan {
  const blockers: string[] = [];
  const purchases: AccessProgramPurchase[] = [];
  let remaining = Math.max(0, observation.money - reserve);
  let ports = observation.ownedPrograms.filter((program) => ACCESS_PROGRAMS.includes(program)).length;

  if (!observation.singularityAvailable) {
    blockers.push("Singularity program acquisition is unavailable.");
  }

  if (!observation.torOwned) {
    if (remaining >= TOR_COST && observation.singularityAvailable) {
      purchases.push(Object.freeze({
        kind: "tor",
        name: "TOR",
        price: TOR_COST,
        portsUnlockedAfterPurchase: ports,
        explanation: "Acquire TOR before purchasing Dark Web programs.",
      }));
      remaining -= TOR_COST;
    } else {
      blockers.push(`TOR requires ${TOR_COST}; spendable money is ${remaining}.`);
    }
  }

  for (const name of requiredPrograms) {
    if (observation.ownedPrograms.includes(name)) continue;
    const offer = observation.availablePrograms.find((program) => program.name === name);
    if (!offer) {
      if (observation.torOwned) blockers.push(`${name} is not currently observable on the Dark Web.`);
      continue;
    }
    if (offer.price > remaining) {
      blockers.push(`${name} costs ${offer.price}; remaining spendable money is ${remaining}.`);
      break;
    }
    ports++;
    purchases.push(Object.freeze({
      kind: "program",
      name,
      price: offer.price,
      portsUnlockedAfterPurchase: ports,
      explanation: `Purchase ${name} to unlock ${ports} useful port opener(s).`,
    }));
    remaining -= offer.price;
  }

  const id = `access-program-plan:${observation.observedAt}:${hash([
    reserve,
    ...purchases.map((purchase) => `${purchase.kind}:${purchase.name}:${purchase.price}`),
  ].join("|"))}`;

  return Object.freeze({
    id,
    observedAt: observation.observedAt,
    reserve,
    spendableMoney: Math.max(0, observation.money - reserve),
    purchases: Object.freeze(purchases),
    blockers: Object.freeze(blockers),
    explanation: purchases.length > 0
      ? `Planned ${purchases.length} access purchase(s) while preserving reserve ${reserve}.`
      : blockers[0] ?? "All required access programs are already owned.",
  });
}

export function executeAccessProgramPlan(
  ns: NS,
  plan: AccessProgramPlan
): AccessProgramExecutionResult {
  const completed: string[] = [];
  const failed: string[] = [];
  let spent = 0;

  for (const purchase of plan.purchases) {
    const currentMoney = ns.getServerMoneyAvailable("home");
    if (currentMoney - purchase.price < plan.reserve) {
      failed.push(`${purchase.name}: reserve would be violated`);
      break;
    }

    let success = false;
    try {
      success = purchase.kind === "tor"
        ? ns.singularity.purchaseTor()
        : ns.singularity.purchaseProgram(purchase.name as ProgramName);
    } catch (error) {
      failed.push(`${purchase.name}: ${error instanceof Error ? error.message : String(error)}`);
      break;
    }

    const validated = purchase.kind === "tor"
      ? ns.scan("home").includes("darkweb")
      : ns.fileExists(purchase.name, "home");
    if (!success || !validated) {
      failed.push(`${purchase.name}: purchase or validation failed`);
      break;
    }
    completed.push(purchase.name);
    spent += purchase.price;
  }

  const status = failed.length === 0
    ? "completed"
    : completed.length > 0
      ? "partial"
      : plan.purchases.length === 0
        ? "blocked"
        : "failed";
  return Object.freeze({
    planId: plan.id,
    status,
    completed: Object.freeze(completed),
    failed: Object.freeze(failed),
    spent,
    explanation: `Access program execution ${status}: completed ${completed.length}/${plan.purchases.length}.`,
  });
}

function hash(value: string): string {
  let result = 2166136261;
  for (let index = 0; index < value.length; index++) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return (result >>> 0).toString(36);
}
