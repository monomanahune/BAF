export const ACCESS_PROGRAMS = Object.freeze([
  "BruteSSH.exe",
  "FTPCrack.exe",
  "relaySMTP.exe",
  "HTTPWorm.exe",
  "SQLInject.exe",
] as const);

export type AccessProgramName = typeof ACCESS_PROGRAMS[number];
export type AccessItemKind = "tor" | "program";
export type AccessObservationStatus = "complete" | "partial" | "unavailable" | "failed";
export type AccessPlanningStatus =
  | "planned"
  | "waiting-for-budget"
  | "nothing-missing"
  | "no-measurable-root-expansion"
  | "capability-unavailable"
  | "observation-incomplete"
  | "failed";

export const TOR_ROUTER_NAME = "TOR Router";
export const TOR_ROUTER_COST = 200_000;

export interface AccessProgramPriceObservation {
  readonly name: AccessProgramName;
  readonly owned: boolean;
  readonly status: "owned" | "observed" | "tor-required" | "unavailable" | "failed";
  readonly price: number | null;
  readonly explanation: string;
}

export interface AccessServerObservation {
  readonly hostname: string;
  readonly rooted: boolean;
  readonly requiredPorts: number;
  readonly maxRam: number;
  readonly usedRam: number;
  readonly freeRam: number;
  readonly tacticallyRelevant: boolean;
}

export interface AccessCapabilitySnapshot {
  readonly torOwned: boolean;
  readonly ownedPrograms: readonly string[];
  readonly portOpeners: number;
}

export interface AccessProgramObservation {
  readonly id: string;
  readonly observedAt: number;
  readonly status: AccessObservationStatus;
  readonly torOwned: boolean;
  readonly torStatus: "present" | "absent" | "unavailable" | "failed";
  readonly torPrice: number;
  readonly ownedPrograms: readonly string[];
  readonly availablePrograms: readonly { readonly name: AccessProgramName; readonly price: number }[];
  readonly programs: readonly AccessProgramPriceObservation[];
  readonly servers: readonly AccessServerObservation[];
  readonly money: number;
  readonly singularityAvailable: boolean;
  readonly purchaseTorAvailable: boolean;
  readonly purchaseProgramAvailable: boolean;
  readonly warnings: readonly string[];
  readonly errors: readonly string[];
}

export interface AccessExpansionCandidate {
  readonly kind: AccessItemKind;
  readonly name: string;
  readonly canonicalOrder: number;
  readonly cost: number;
  readonly capabilitiesBefore: AccessCapabilitySnapshot;
  readonly capabilitiesAfter: AccessCapabilitySnapshot;
  readonly newlyRootableServers: readonly AccessServerObservation[];
  readonly projectedUsableRamGain: number;
  readonly projectedFreeRamGain: number;
  readonly prerequisiteForServers: readonly AccessServerObservation[];
  readonly prerequisiteProjectedRamGain: number;
  readonly reason: string;
}

export interface AccessAcquisitionPlan {
  readonly id: string;
  readonly observationId: string;
  readonly observedAt: number;
  readonly item: Readonly<{ kind: AccessItemKind; name: string }>;
  readonly cost: number;
  readonly availableMoney: number;
  readonly spendableMoney: number;
  readonly reserve: number;
  readonly capabilitiesBefore: AccessCapabilitySnapshot;
  readonly capabilitiesAfter: AccessCapabilitySnapshot;
  readonly newlyRootableServers: readonly AccessServerObservation[];
  readonly projectedUsableRamGain: number;
  readonly projectedFreeRamGain: number;
  readonly prerequisiteForServers: readonly AccessServerObservation[];
  readonly prerequisiteProjectedRamGain: number;
  readonly networkFingerprint: string;
  readonly reason: string;
  readonly selectionPolicy: string;
}

/** Compatibility projection retained for the existing progression boundary. */
export interface AccessProgramPurchase {
  readonly kind: AccessItemKind;
  readonly name: string;
  readonly price: number;
  readonly portsUnlockedAfterPurchase: number;
  readonly explanation: string;
}

export interface AccessProgramPlan {
  readonly id: string;
  readonly observedAt: number;
  readonly status: AccessPlanningStatus;
  readonly reserve: number;
  readonly availableMoney: number;
  readonly spendableMoney: number;
  readonly acquisition: AccessAcquisitionPlan | null;
  readonly candidates: readonly AccessExpansionCandidate[];
  readonly purchases: readonly AccessProgramPurchase[];
  readonly blockers: readonly string[];
  readonly explanation: string;
}

export interface AccessPlanningPolicy {
  readonly maximumPurchaseCost: number | null;
  readonly allowPrerequisiteBridge: boolean;
}

export const DEFAULT_ACCESS_PLANNING_POLICY: AccessPlanningPolicy = Object.freeze({
  maximumPurchaseCost: null,
  allowPrerequisiteBridge: true,
});

const SELECTION_POLICY = "highest immediate usable RAM; most immediate servers; lowest cost; canonical access order; prerequisite bridge only toward the nearest observed measurable RAM gain";

export function planAccessPrograms(
  observation: AccessProgramObservation,
  reserve: number,
  requiredPrograms: readonly string[] = ACCESS_PROGRAMS,
  policy: AccessPlanningPolicy = DEFAULT_ACCESS_PLANNING_POLICY
): AccessProgramPlan {
  const financialReserve = finiteNonNegative(reserve);
  const availableMoney = finiteNonNegative(observation.money);
  const spendableMoney = Math.max(0, availableMoney - financialReserve);
  const required = ACCESS_PROGRAMS.filter((program) => requiredPrograms.includes(program));
  const missing = required.filter((program) => !observation.ownedPrograms.includes(program));

  if (observation.status === "failed") {
    return planningResult(observation, "failed", financialReserve, availableMoney, null, [], observation.errors, "Access observation failed; no acquisition decision is safe.");
  }
  if (observation.errors.length > 0) {
    return planningResult(observation, "observation-incomplete", financialReserve, availableMoney, null, [], observation.errors, "Access observation contains ownership, Home or network errors; no acquisition decision is safe.");
  }
  if (missing.length === 0) {
    return planningResult(observation, "nothing-missing", financialReserve, availableMoney, null, [], [], "All required port-opening programs are already owned.");
  }

  const capabilitiesBefore = capabilitySnapshot(observation.torOwned, observation.ownedPrograms);
  if (!observation.torOwned) {
    const future = projectedFutureGain(observation.servers, capabilitiesBefore.portOpeners, missing.length);
    if (future.servers.length === 0) {
      return planningResult(observation, "no-measurable-root-expansion", financialReserve, availableMoney, null, [], [], "TOR is missing, but the observed network contains no measurable RAM expansion reachable with the missing programs.");
    }
    const candidate = freezeCandidate({
      kind: "tor",
      name: TOR_ROUTER_NAME,
      canonicalOrder: 0,
      cost: observation.torPrice,
      capabilitiesBefore,
      capabilitiesAfter: capabilitySnapshot(true, observation.ownedPrograms),
      newlyRootableServers: [],
      projectedUsableRamGain: 0,
      projectedFreeRamGain: 0,
      prerequisiteForServers: future.servers,
      prerequisiteProjectedRamGain: future.ram,
      reason: `TOR is the required Dark Web prerequisite for the nearest observed root expansion (${future.servers.length} server(s), ${future.ram}GB potential RAM).`,
    });
    if (!observation.singularityAvailable || !observation.purchaseTorAvailable || observation.torStatus === "unavailable") {
      return planningResult(observation, "capability-unavailable", financialReserve, availableMoney, null, [candidate], ["Singularity TOR acquisition is unavailable."], candidate.reason);
    }
    return resultForSelectedCandidate(observation, candidate, [candidate], financialReserve, availableMoney, policy);
  }

  if (!observation.singularityAvailable || !observation.purchaseProgramAvailable) {
    return planningResult(observation, "capability-unavailable", financialReserve, availableMoney, null, [], ["Singularity program acquisition is unavailable."], "Port-opening programs are missing, but the mutation capability is unavailable.");
  }

  const candidates = missing.flatMap((program) => {
    const price = observation.programs.find((entry) => entry.name === program);
    if (!price || price.status !== "observed" || price.price === null || !Number.isFinite(price.price) || price.price <= 0) return [];
    return [evaluateAccessExpansionCandidate(observation, { kind: "program", name: program }, price.price, required)];
  });

  const incompletePrices = missing.filter((program) => !candidates.some((candidate) => candidate.name === program));
  if (incompletePrices.length > 0) {
    return planningResult(
      observation,
      "observation-incomplete",
      financialReserve,
      availableMoney,
      null,
      Object.freeze([...candidates].sort(compareAccessExpansionCandidates)),
      [`Prices unavailable for: ${incompletePrices.join(", ")}.`],
      "The complete missing-program price set is required before deterministic comparison; no purchase is safe."
    );
  }

  const immediate = candidates.filter((candidate) => candidate.newlyRootableServers.length > 0);
  const bridge = policy.allowPrerequisiteBridge
    ? candidates.filter((candidate) => candidate.newlyRootableServers.length === 0 && candidate.prerequisiteForServers.length > 0)
    : [];
  const useful = immediate.length > 0 ? immediate : bridge;
  const ordered = Object.freeze([...candidates].sort(compareAccessExpansionCandidates));

  if (useful.length === 0) {
    return planningResult(observation, "no-measurable-root-expansion", financialReserve, availableMoney, null, ordered, [], "No missing program currently creates or bridges toward an observed usable RAM expansion.");
  }

  const selected = [...useful].sort(compareAccessExpansionCandidates)[0];
  return resultForSelectedCandidate(observation, selected, ordered, financialReserve, availableMoney, policy);
}

export function evaluateAccessExpansionCandidate(
  observation: AccessProgramObservation,
  item: Readonly<{ kind: AccessItemKind; name: string }>,
  cost: number,
  requiredPrograms: readonly string[] = ACCESS_PROGRAMS
): AccessExpansionCandidate {
  const before = capabilitySnapshot(observation.torOwned, observation.ownedPrograms);
  if (item.kind === "tor") {
    const missingCount = ACCESS_PROGRAMS.filter((program) => requiredPrograms.includes(program) && !before.ownedPrograms.includes(program)).length;
    const future = projectedFutureGain(observation.servers, before.portOpeners, missingCount);
    return freezeCandidate({
      kind: "tor",
      name: item.name,
      canonicalOrder: 0,
      cost,
      capabilitiesBefore: before,
      capabilitiesAfter: capabilitySnapshot(true, before.ownedPrograms),
      newlyRootableServers: [],
      projectedUsableRamGain: 0,
      projectedFreeRamGain: 0,
      prerequisiteForServers: future.servers,
      prerequisiteProjectedRamGain: future.ram,
      reason: "TOR is the required prerequisite for Dark Web program acquisition.",
    });
  }

  const program = item.name as AccessProgramName;
  const afterPrograms = ACCESS_PROGRAMS.filter((name) => before.ownedPrograms.includes(name) || name === program);
  const after = capabilitySnapshot(true, afterPrograms);
  const newlyRootableServers = rootableGain(observation.servers, before.portOpeners, after.portOpeners);
  const missingAfter = ACCESS_PROGRAMS.filter((name) => requiredPrograms.includes(name) && !after.ownedPrograms.includes(name)).length;
  const future = newlyRootableServers.length === 0
    ? projectedFutureGain(observation.servers, after.portOpeners, missingAfter)
    : { servers: Object.freeze([]) as readonly AccessServerObservation[], ram: 0 };
  const projectedUsableRamGain = sum(newlyRootableServers, (server) => server.maxRam);
  const projectedFreeRamGain = sum(newlyRootableServers, (server) => server.freeRam);
  return freezeCandidate({
    kind: "program",
    name: program,
    canonicalOrder: ACCESS_PROGRAMS.indexOf(program) + 1,
    cost,
    capabilitiesBefore: before,
    capabilitiesAfter: after,
    newlyRootableServers,
    projectedUsableRamGain,
    projectedFreeRamGain,
    prerequisiteForServers: future.servers,
    prerequisiteProjectedRamGain: future.ram,
    reason: newlyRootableServers.length > 0
      ? `${program} raises available port openers to ${after.portOpeners}, making ${newlyRootableServers.length} observed server(s) rootable with ${projectedUsableRamGain}GB potential RAM.`
      : `${program} is an explicit prerequisite bridge toward ${future.servers.length} observed server(s) with ${future.ram}GB potential RAM.`,
  });
}

export function compareAccessExpansionCandidates(a: AccessExpansionCandidate, b: AccessExpansionCandidate): number {
  return b.projectedUsableRamGain - a.projectedUsableRamGain ||
    b.newlyRootableServers.length - a.newlyRootableServers.length ||
    b.prerequisiteProjectedRamGain - a.prerequisiteProjectedRamGain ||
    b.prerequisiteForServers.length - a.prerequisiteForServers.length ||
    a.cost - b.cost ||
    a.canonicalOrder - b.canonicalOrder ||
    a.name.localeCompare(b.name);
}

export function accessNetworkFingerprint(servers: readonly AccessServerObservation[]): string {
  return hash(servers
    .map((server) => `${server.hostname}:${server.rooted ? 1 : 0}:${server.requiredPorts}:${server.maxRam}:${server.usedRam}`)
    .sort()
    .join("|"));
}

function resultForSelectedCandidate(
  observation: AccessProgramObservation,
  candidate: AccessExpansionCandidate,
  candidates: readonly AccessExpansionCandidate[],
  reserve: number,
  availableMoney: number,
  policy: AccessPlanningPolicy
): AccessProgramPlan {
  if (policy.maximumPurchaseCost !== null && candidate.cost > policy.maximumPurchaseCost) {
    return planningResult(observation, "capability-unavailable", reserve, availableMoney, null, candidates, [`Selected cost ${candidate.cost} exceeds configured limit ${policy.maximumPurchaseCost}.`], candidate.reason);
  }
  const acquisition = freezeAcquisitionPlan(observation, candidate, reserve, availableMoney);
  const affordable = candidate.cost <= Math.max(0, availableMoney - reserve);
  return planningResult(
    observation,
    affordable ? "planned" : "waiting-for-budget",
    reserve,
    availableMoney,
    acquisition,
    candidates,
    affordable ? [] : [`${candidate.name} costs ${candidate.cost}; ${Math.max(0, availableMoney - reserve)} is spendable after reserve ${reserve}.`],
    affordable ? candidate.reason : `Waiting for ${candidate.name} while preserving reserve ${reserve}. ${candidate.reason}`
  );
}

function freezeAcquisitionPlan(
  observation: AccessProgramObservation,
  candidate: AccessExpansionCandidate,
  reserve: number,
  availableMoney: number
): AccessAcquisitionPlan {
  const identity = [
    observation.id,
    candidate.kind,
    candidate.name,
    candidate.cost,
    reserve,
    candidate.capabilitiesBefore.portOpeners,
    candidate.newlyRootableServers.map((server) => server.hostname).join(","),
    candidate.prerequisiteForServers.map((server) => server.hostname).join(","),
  ].join("|");
  return Object.freeze({
    id: `access-acquisition-plan:${hash(identity)}`,
    observationId: observation.id,
    observedAt: observation.observedAt,
    item: Object.freeze({ kind: candidate.kind, name: candidate.name }),
    cost: candidate.cost,
    availableMoney,
    spendableMoney: Math.max(0, availableMoney - reserve),
    reserve,
    capabilitiesBefore: candidate.capabilitiesBefore,
    capabilitiesAfter: candidate.capabilitiesAfter,
    newlyRootableServers: candidate.newlyRootableServers,
    projectedUsableRamGain: candidate.projectedUsableRamGain,
    projectedFreeRamGain: candidate.projectedFreeRamGain,
    prerequisiteForServers: candidate.prerequisiteForServers,
    prerequisiteProjectedRamGain: candidate.prerequisiteProjectedRamGain,
    networkFingerprint: accessNetworkFingerprint(observation.servers),
    reason: candidate.reason,
    selectionPolicy: SELECTION_POLICY,
  });
}

function planningResult(
  observation: AccessProgramObservation,
  status: AccessPlanningStatus,
  reserve: number,
  availableMoney: number,
  acquisition: AccessAcquisitionPlan | null,
  candidates: readonly AccessExpansionCandidate[],
  blockers: readonly string[],
  explanation: string
): AccessProgramPlan {
  const purchases = acquisition
    ? [Object.freeze({
      kind: acquisition.item.kind,
      name: acquisition.item.name,
      price: acquisition.cost,
      portsUnlockedAfterPurchase: acquisition.capabilitiesAfter.portOpeners,
      explanation: acquisition.reason,
    })]
    : [];
  return Object.freeze({
    id: acquisition?.id ?? `access-planning:${observation.id}:${status}`,
    observedAt: observation.observedAt,
    status,
    reserve,
    availableMoney,
    spendableMoney: Math.max(0, availableMoney - reserve),
    acquisition,
    candidates: Object.freeze([...candidates]),
    purchases: Object.freeze(purchases),
    blockers: Object.freeze([...blockers]),
    explanation,
  });
}

function capabilitySnapshot(torOwned: boolean, programs: readonly string[]): AccessCapabilitySnapshot {
  const ownedPrograms = ACCESS_PROGRAMS.filter((program) => programs.includes(program));
  return Object.freeze({
    torOwned,
    ownedPrograms: Object.freeze(ownedPrograms),
    portOpeners: ownedPrograms.length,
  });
}

function rootableGain(
  servers: readonly AccessServerObservation[],
  beforePorts: number,
  afterPorts: number
): readonly AccessServerObservation[] {
  return Object.freeze(servers
    .filter((server) => !server.rooted && server.tacticallyRelevant && server.requiredPorts > beforePorts && server.requiredPorts <= afterPorts)
    .sort((a, b) => a.hostname.localeCompare(b.hostname)));
}

function projectedFutureGain(
  servers: readonly AccessServerObservation[],
  currentPorts: number,
  remainingPrograms: number
): { readonly servers: readonly AccessServerObservation[]; readonly ram: number } {
  const nearestRequiredPorts = servers
    .filter((server) => !server.rooted && server.tacticallyRelevant && server.requiredPorts > currentPorts && server.requiredPorts <= currentPorts + remainingPrograms)
    .reduce((nearest, server) => Math.min(nearest, server.requiredPorts), Number.POSITIVE_INFINITY);
  const projected = Number.isFinite(nearestRequiredPorts)
    ? servers.filter((server) => !server.rooted && server.tacticallyRelevant && server.requiredPorts === nearestRequiredPorts)
    : [];
  const ordered = Object.freeze([...projected].sort((a, b) => a.hostname.localeCompare(b.hostname)));
  return Object.freeze({ servers: ordered, ram: sum(ordered, (server) => server.maxRam) });
}

function freezeCandidate(candidate: AccessExpansionCandidate): AccessExpansionCandidate {
  const freezeServers = (servers: readonly AccessServerObservation[]) => Object.freeze(servers.map((server) => Object.freeze({ ...server })));
  return Object.freeze({
    ...candidate,
    capabilitiesBefore: Object.freeze({
      ...candidate.capabilitiesBefore,
      ownedPrograms: Object.freeze([...candidate.capabilitiesBefore.ownedPrograms]),
    }),
    capabilitiesAfter: Object.freeze({
      ...candidate.capabilitiesAfter,
      ownedPrograms: Object.freeze([...candidate.capabilitiesAfter.ownedPrograms]),
    }),
    newlyRootableServers: freezeServers(candidate.newlyRootableServers),
    prerequisiteForServers: freezeServers(candidate.prerequisiteForServers),
  });
}

function sum<T>(values: readonly T[], select: (value: T) => number): number {
  return values.reduce((total, value) => total + select(value), 0);
}

function finiteNonNegative(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function hash(value: string): string {
  let result = 2166136261;
  for (let index = 0; index < value.length; index++) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return (result >>> 0).toString(36);
}
