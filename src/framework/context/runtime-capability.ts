import type { NS } from "@ns";
import { getRootedServers } from "../common/network";

export type RuntimeCapabilityId =
  | "distributed-lightweight-execution"
  | "target-preparation"
  | "normal-money-execution"
  | "normal-xp-execution"
  | "atomic-batch-execution"
  | "strategic-runtime"
  | "singularity-observation"
  | "program-acquisition"
  | "faction-work"
  | "augmentation-purchase"
  | "augmentation-installation";

export type RuntimeCapabilityStatus =
  | "available"
  | "unavailable"
  | "unknown"
  | "failed";

export interface RuntimeCapability {
  readonly id: RuntimeCapabilityId;
  readonly status: RuntimeCapabilityStatus;
  readonly available: boolean;
  readonly measuredRamCost: number | null;
  readonly missingPrerequisites: readonly string[];
  readonly reason: string;
}

export interface RuntimeCapabilitySet {
  readonly observedAt: number;
  readonly availableRootedRam: number;
  readonly eligibleHosts: readonly string[];
  readonly capabilities: readonly RuntimeCapability[];
  readonly warnings: readonly string[];
}

export interface RuntimeCapabilityObservationOptions {
  readonly homeReservedRam: number;
  readonly reclaimableScripts?: readonly string[];
  readonly observedAt?: number;
}

export function observeRuntimeCapabilities(
  ns: NS,
  options: RuntimeCapabilityObservationOptions
): RuntimeCapabilitySet {
  const observedAt = options.observedAt ?? Date.now();

  try {
    const eligibleHosts = getRootedServers(ns)
      .filter((host) => ns.getServerMaxRam(host) > 0)
      .sort(compareHosts);
    const availableRootedRam = eligibleHosts.reduce(
      (total, host) => total + usableRam(ns, host, options.homeReservedRam, options.reclaimableScripts ?? []),
      0
    );
    const singularity = (ns as unknown as { singularity?: Record<string, unknown> }).singularity;
    const progressionRuntimeRam = measuredScriptRam(ns, "progression-runtime.js");
    const optionalHomeRam = usableRam(ns, "home", options.homeReservedRam, options.reclaimableScripts ?? []);

    const capabilities: RuntimeCapability[] = [
      scriptCapability(
        ns,
        "distributed-lightweight-execution",
        ["loop.js"],
        availableRootedRam,
        "Distributed lightweight execution requires the fallback worker."
      ),
      scriptCapability(
        ns,
        "target-preparation",
        ["grow-once.js", "weaken-once.js"],
        availableRootedRam,
        "Target preparation requires grow and weaken workers."
      ),
      scriptCapability(
        ns,
        "normal-money-execution",
        ["farm.js"],
        availableRootedRam,
        "Normal money execution requires explicit hack/grow/weaken role workers.",
        3
      ),
      scriptCapability(
        ns,
        "normal-xp-execution",
        ["farm-xp.js"],
        availableRootedRam,
        "Normal XP execution requires the XP worker."
      ),
      scriptCapability(
        ns,
        "atomic-batch-execution",
        ["hack-once.js", "grow-once.js", "weaken-once.js"],
        availableRootedRam,
        "Atomic batching requires all one-shot workers.",
        4
      ),
      scriptCapability(
        ns,
        "strategic-runtime",
        ["strategic-runtime.js"],
        optionalHomeRam,
        "Strategic runtime is an optional separately measured process."
      ),
      apiCapability(
        "singularity-observation",
        singularity,
        ["getOwnedAugmentations", "checkFactionInvitations"],
        progressionRuntimeRam,
        optionalHomeRam,
        "Singularity observation requires owned augmentations and invitations APIs."
      ),
      apiCapability(
        "program-acquisition",
        singularity,
        ["purchaseTor", "purchaseProgram", "getDarkwebPrograms", "getDarkwebProgramCost"],
        progressionRuntimeRam,
        optionalHomeRam,
        "Program acquisition requires the Dark Web purchase APIs."
      ),
      apiCapability(
        "faction-work",
        singularity,
        ["checkFactionInvitations", "joinFaction", "getFactionRep", "getFactionWorkTypes", "workForFaction"],
        progressionRuntimeRam,
        optionalHomeRam,
        "Faction progression requires invitation, reputation and work APIs."
      ),
      apiCapability(
        "augmentation-purchase",
        singularity,
        ["purchaseAugmentation", "getAugmentationPrice", "getAugmentationRepReq"],
        progressionRuntimeRam,
        optionalHomeRam,
        "Augmentation purchasing requires purchase and final validation APIs."
      ),
      apiCapability(
        "augmentation-installation",
        singularity,
        ["getOwnedAugmentations", "installAugmentations"],
        progressionRuntimeRam,
        optionalHomeRam,
        "Augmentation installation requires queued ownership observation and installAugmentations."
      ),
    ];

    return Object.freeze({
      observedAt,
      availableRootedRam,
      eligibleHosts: Object.freeze(eligibleHosts),
      capabilities: Object.freeze(capabilities),
      warnings: Object.freeze([]),
    });
  } catch (error) {
    return Object.freeze({
      observedAt,
      availableRootedRam: 0,
      eligibleHosts: Object.freeze([]),
      capabilities: Object.freeze([]),
      warnings: Object.freeze([
        `Runtime capability observation failed: ${error instanceof Error ? error.message : String(error)}`,
      ]),
    });
  }
}

export function getRuntimeCapability(
  set: RuntimeCapabilitySet,
  id: RuntimeCapabilityId
): RuntimeCapability | null {
  return set.capabilities.find((capability) => capability.id === id) ?? null;
}

function scriptCapability(
  ns: NS,
  id: RuntimeCapabilityId,
  scripts: readonly string[],
  availableRam: number,
  explanation: string,
  minimumCopies = 1
): RuntimeCapability {
  const missing = scripts.filter((script) => !ns.fileExists(script, "home"));
  const costs = scripts.map((script) => ns.getScriptRam(script, "home"));
  const invalid = scripts.filter((_, index) => costs[index] <= 0);
  const measuredRamCost = costs.every((cost) => cost > 0)
    ? costs.reduce((total, cost) => total + cost, 0) * minimumCopies
    : null;
  const prerequisites = [
    ...missing.map((script) => `missing script ${script}`),
    ...invalid.filter((script) => !missing.includes(script)).map((script) => `unknown RAM cost for ${script}`),
  ];

  if (prerequisites.length > 0) {
    return capability(id, "unknown", measuredRamCost, prerequisites, `${explanation} ${prerequisites.join("; ")}.`);
  }

  if (measuredRamCost === null || availableRam + 1e-9 < measuredRamCost) {
    return capability(
      id,
      "unavailable",
      measuredRamCost,
      [`needs ${measuredRamCost ?? "unknown"}GB; ${availableRam.toFixed(2)}GB available`],
      `${explanation} The measured RAM requirement is not currently affordable.`
    );
  }

  return capability(id, "available", measuredRamCost, [], `${explanation} Measured cost ${measuredRamCost.toFixed(2)}GB.`);
}

function apiCapability(
  id: RuntimeCapabilityId,
  namespace: Record<string, unknown> | undefined,
  functions: readonly string[],
  measuredRamCost: number | null,
  affordableRam: number,
  explanation: string
): RuntimeCapability {
  if (!namespace) {
    return capability(id, "unavailable", measuredRamCost, ["Singularity namespace unavailable"], explanation);
  }

  const missing = functions.filter((name) => typeof namespace[name] !== "function");
  if (measuredRamCost === null) {
    return capability(id, "unknown", null, ["progression-runtime.js RAM cost unavailable"], explanation);
  }
  if (measuredRamCost > affordableRam) {
    return capability(
      id,
      "unavailable",
      measuredRamCost,
      [`needs ${measuredRamCost}GB on home; ${affordableRam.toFixed(2)}GB available after reserve`],
      explanation
    );
  }
  return missing.length > 0
    ? capability(id, "unavailable", measuredRamCost, missing.map((name) => `missing API ${name}`), explanation)
    : capability(id, "available", measuredRamCost, [], explanation);
}

function capability(
  id: RuntimeCapabilityId,
  status: RuntimeCapabilityStatus,
  measuredRamCost: number | null,
  missingPrerequisites: readonly string[],
  reason: string
): RuntimeCapability {
  return Object.freeze({
    id,
    status,
    available: status === "available",
    measuredRamCost,
    missingPrerequisites: Object.freeze([...missingPrerequisites]),
    reason,
  });
}

function usableRam(
  ns: NS,
  host: string,
  homeReservedRam: number,
  reclaimableScripts: readonly string[]
): number {
  const reserve = host === "home" ? homeReservedRam : 0;
  const reclaimable = ns.ps(host).reduce((total, process) => {
    if (!reclaimableScripts.includes(process.filename)) return total;
    return total + ns.getScriptRam(process.filename, host) * process.threads;
  }, 0);
  return Math.max(0, ns.getServerMaxRam(host) - ns.getServerUsedRam(host) + reclaimable - reserve);
}

function compareHosts(a: string, b: string): number {
  if (a === "home") return 1;
  if (b === "home") return -1;
  return a.localeCompare(b);
}

function measuredScriptRam(ns: NS, script: string): number | null {
  if (!ns.fileExists(script, "home")) return null;
  const ram = ns.getScriptRam(script, "home");
  return Number.isFinite(ram) && ram > 0 ? ram : null;
}
