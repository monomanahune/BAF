import type { NS, ProgramName } from "@ns";
import { getAllServers } from "../common/network";
import {
  ACCESS_PROGRAMS,
  TOR_ROUTER_COST,
  type AccessProgramName,
  type AccessProgramObservation,
  type AccessProgramPriceObservation,
  type AccessServerObservation,
} from "./access-program";

export interface AccessCapabilityObservationOptions {
  readonly observedAt?: number;
}

/** Reads access, Home and network facts. It never purchases or roots anything. */
export class AccessCapabilityRepository {
  constructor(private readonly ns: NS) {}

  observe(options: AccessCapabilityObservationOptions = {}): AccessProgramObservation {
    const observedAt = options.observedAt ?? Date.now();
    const warnings: string[] = [];
    const errors: string[] = [];
    const singularity = observeSingularityCapability(this.ns, warnings);
    let torOwned = false;
    let torStatus: AccessProgramObservation["torStatus"] = "unavailable";
    let money = 0;
    let servers: readonly AccessServerObservation[] = Object.freeze([]);

    try {
      torOwned = this.ns.scan("home").includes("darkweb");
      torStatus = torOwned ? "present" : "absent";
    } catch (error) {
      errors.push(`TOR observation failed: ${message(error)}`);
      torStatus = "failed";
    }

    try {
      money = this.ns.getServerMoneyAvailable("home");
      if (!Number.isFinite(money) || money < 0) throw new Error(`invalid Home money ${money}`);
    } catch (error) {
      errors.push(`Home money observation failed: ${message(error)}`);
      money = 0;
    }

    const ownedPrograms: AccessProgramName[] = [];
    for (const program of ACCESS_PROGRAMS) {
      try {
        if (this.ns.fileExists(program, "home")) ownedPrograms.push(program);
      } catch (error) {
        errors.push(`${program} ownership observation failed: ${message(error)}`);
      }
    }

    try {
      servers = Object.freeze(getAllServers(this.ns)
        .map((hostname) => observeServer(this.ns, hostname))
        .sort((a, b) => a.hostname.localeCompare(b.hostname)));
    } catch (error) {
      errors.push(`Network observation failed: ${message(error)}`);
    }

    const darkwebPrograms = new Set<string>();
    let darkwebListObserved = false;
    if (torOwned && singularity.available && singularity.darkwebObservationAvailable) {
      try {
        for (const program of this.ns.singularity.getDarkwebPrograms()) darkwebPrograms.add(String(program));
        darkwebListObserved = true;
      } catch (error) {
        warnings.push(`Dark Web inventory observation failed: ${message(error)}`);
      }
    }

    const programs = ACCESS_PROGRAMS.map((program) => observeProgramPrice(
      this.ns,
      program,
      ownedPrograms.includes(program),
      torOwned,
      singularity.available && singularity.priceObservationAvailable,
      darkwebListObserved,
      darkwebPrograms,
      warnings
    ));
    const availablePrograms = programs
      .filter((program): program is AccessProgramPriceObservation & { readonly price: number } =>
        program.status === "observed" && program.price !== null)
      .map((program) => Object.freeze({ name: program.name, price: program.price }));

    const status: AccessProgramObservation["status"] = errors.length > 0 && (torStatus === "failed" || servers.length === 0)
      ? "failed"
      : !singularity.available
        ? "unavailable"
        : warnings.length > 0 || errors.length > 0 || (torOwned && programs.some((program) => program.status === "failed"))
          ? "partial"
          : "complete";
    const identity = [
      observedAt,
      status,
      torStatus,
      money,
      ownedPrograms.join(","),
      programs.map((program) => `${program.name}:${program.status}:${program.price ?? "?"}`).join(","),
      servers.map((server) => `${server.hostname}:${server.rooted ? 1 : 0}:${server.requiredPorts}:${server.maxRam}:${server.usedRam}`).join(","),
    ].join("|");

    return Object.freeze({
      id: `access-observation:${observedAt}:${hash(identity)}`,
      observedAt,
      status,
      torOwned,
      torStatus,
      torPrice: TOR_ROUTER_COST,
      ownedPrograms: Object.freeze(ownedPrograms),
      availablePrograms: Object.freeze(availablePrograms),
      programs: Object.freeze(programs),
      servers,
      money,
      singularityAvailable: singularity.available,
      purchaseTorAvailable: singularity.purchaseTorAvailable,
      purchaseProgramAvailable: singularity.purchaseProgramAvailable,
      warnings: Object.freeze(warnings),
      errors: Object.freeze(errors),
    });
  }
}

function observeSingularityCapability(
  ns: NS,
  warnings: string[]
): {
  readonly available: boolean;
  readonly purchaseTorAvailable: boolean;
  readonly purchaseProgramAvailable: boolean;
  readonly darkwebObservationAvailable: boolean;
  readonly priceObservationAvailable: boolean;
} {
  const namespace = (ns as unknown as { singularity?: Partial<NS["singularity"]> }).singularity;
  const purchaseTorAvailable = typeof namespace?.purchaseTor === "function";
  const purchaseProgramAvailable = typeof namespace?.purchaseProgram === "function";
  const darkwebObservationAvailable = typeof namespace?.getDarkwebPrograms === "function";
  const priceObservationAvailable = typeof namespace?.getDarkwebProgramCost === "function";
  let sourceFileAvailable: boolean | null = null;

  try {
    if (typeof ns.getResetInfo === "function") {
      const reset = ns.getResetInfo();
      sourceFileAvailable = reset.currentNode === 4 || (reset.ownedSF.get(4) ?? 0) > 0;
    }
  } catch (error) {
    warnings.push(`Singularity entitlement observation failed: ${message(error)}`);
  }

  const functionsAvailable = purchaseTorAvailable && purchaseProgramAvailable && darkwebObservationAvailable && priceObservationAvailable;
  return Object.freeze({
    available: functionsAvailable && sourceFileAvailable !== false,
    purchaseTorAvailable: purchaseTorAvailable && sourceFileAvailable !== false,
    purchaseProgramAvailable: purchaseProgramAvailable && sourceFileAvailable !== false,
    darkwebObservationAvailable,
    priceObservationAvailable,
  });
}

function observeProgramPrice(
  ns: NS,
  name: AccessProgramName,
  owned: boolean,
  torOwned: boolean,
  priceAvailable: boolean,
  listObserved: boolean,
  listedPrograms: ReadonlySet<string>,
  warnings: string[]
): AccessProgramPriceObservation {
  if (owned) return programObservation(name, true, "owned", 0, `${name} is already owned.`);
  if (!torOwned) return programObservation(name, false, "tor-required", null, "TOR is required before Dark Web prices can be observed.");
  if (!priceAvailable) return programObservation(name, false, "unavailable", null, "Dark Web price observation is unavailable.");
  if (listObserved && !listedPrograms.has(name)) {
    return programObservation(name, false, "unavailable", null, `${name} is not present in the observed Dark Web inventory.`);
  }
  try {
    const price = ns.singularity.getDarkwebProgramCost(name as ProgramName);
    if (!Number.isFinite(price) || price <= 0) {
      warnings.push(`${name} returned invalid Dark Web price ${price}.`);
      return programObservation(name, false, "failed", null, `Invalid observed price ${price}.`);
    }
    return programObservation(name, false, "observed", price, `${name} costs ${price}.`);
  } catch (error) {
    const detail = message(error);
    warnings.push(`${name} price observation failed: ${detail}`);
    return programObservation(name, false, "failed", null, detail);
  }
}

function programObservation(
  name: AccessProgramName,
  owned: boolean,
  status: AccessProgramPriceObservation["status"],
  price: number | null,
  explanation: string
): AccessProgramPriceObservation {
  return Object.freeze({ name, owned, status, price, explanation });
}

function observeServer(ns: NS, hostname: string): AccessServerObservation {
  const maxRam = ns.getServerMaxRam(hostname);
  const usedRam = ns.getServerUsedRam(hostname);
  return Object.freeze({
    hostname,
    rooted: ns.hasRootAccess(hostname),
    requiredPorts: ns.getServerNumPortsRequired(hostname),
    maxRam,
    usedRam,
    freeRam: Math.max(0, maxRam - usedRam),
    tacticallyRelevant: hostname !== "home" && maxRam > 0,
  });
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function hash(value: string): string {
  let result = 2166136261;
  for (let index = 0; index < value.length; index++) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return (result >>> 0).toString(36);
}
