import type { NS } from "@ns";
import { getRootedServers } from "../common/network";
import { observeRuntimeCapabilities } from "../context/runtime-capability";
import type { AccessAcquisitionCycleResult } from "../managers/access-acquisition-manager";
import type { AccessRuntimeCapacityCycleResult } from "../managers/access-runtime-capacity-manager";

export const ACCESS_RECOVERY_EVIDENCE_FILE = "/data/baf-access-recovery-evidence.json";
export const ACCESS_RECOVERY_EVIDENCE_LIMIT = 32;

export interface AccessRecoveryHostSnapshot {
  readonly hostname: string;
  readonly maxRam: number;
  readonly usableRam: number;
  readonly freeRam: number;
  readonly activeTacticalThreads: number;
  readonly activeTacticalScripts: readonly string[];
}

export interface AccessRecoveryRuntimeSnapshot {
  readonly observedAt: number;
  readonly rootedHostCount: number;
  readonly usableHostCount: number;
  readonly usableRam: number;
  readonly freeRam: number;
  readonly activeTacticalHostCount: number;
  readonly activeTacticalThreadCount: number;
  readonly activeTacticalHosts: readonly string[];
  readonly homeReservedRam: number;
  readonly homeReservePreserved: boolean;
  readonly hosts: readonly AccessRecoveryHostSnapshot[];
  readonly errors: readonly string[];
}

export interface AccessRecoveryPlanEvidence {
  readonly id: string | null;
  readonly status: string;
  readonly item: string | null;
  readonly cost: number;
  readonly availableMoney: number;
  readonly spendableMoney: number;
  readonly reserve: number;
  readonly projectedNewlyRootableHosts: readonly string[];
  readonly projectedUsableRamGain: number;
  readonly prerequisiteUsableRamGain: number;
  readonly observedAt: number;
}

export interface AccessRecoveryAccessEvidence {
  readonly kind: "access-cycle";
  readonly cycleId: string;
  readonly cycleStatus: string;
  readonly observationStatus: string;
  readonly singularityAvailable: boolean;
  readonly torStatus: string;
  readonly ownedPrograms: readonly string[];
  readonly plan: AccessRecoveryPlanEvidence;
  readonly validationStatus: string;
  readonly validatedAt: number | null;
  readonly purchaseStatus: string;
  readonly purchaseAttempted: boolean;
  readonly ownershipVerified: boolean;
  readonly rootStatus: string;
  readonly newRootedHosts: readonly string[];
  readonly errors: readonly string[];
}

export interface AccessRecoveryCapacityEvidence {
  readonly kind: "capacity-cycle";
  readonly cycleStatus: string;
  readonly observationStatus: string;
  readonly requiredRam: number;
  readonly targetRam: number;
  readonly cost: number;
  readonly availableMoney: number;
  readonly spendableMoney: number;
  readonly reserve: number;
  readonly validationStatus: string;
  readonly purchaseStatus: string;
  readonly purchaseAttempts: number;
  readonly acquiredHostname: string | null;
  readonly acquiredRam: number;
  readonly errors: readonly string[];
}

export type AccessRecoveryEvidencePayload =
  | AccessRecoveryAccessEvidence
  | AccessRecoveryCapacityEvidence;

export interface AccessRecoveryEvidenceEntry {
  readonly sequence: number;
  readonly firstObservedAt: number;
  readonly lastObservedAt: number;
  readonly repeatCount: number;
  readonly fingerprint: string;
  readonly payload: AccessRecoveryEvidencePayload;
  readonly before: AccessRecoveryRuntimeSnapshot;
  readonly after: AccessRecoveryRuntimeSnapshot;
}

export interface AccessRecoveryEvidenceSnapshot {
  readonly version: 1;
  readonly runId: string;
  readonly limit: number;
  readonly nextSequence: number;
  readonly droppedCount: number;
  readonly entries: readonly AccessRecoveryEvidenceEntry[];
  readonly warnings: readonly string[];
}

export function observeAccessRecoveryRuntime(
  ns: NS,
  homeReservedRam: number,
  managedScripts: readonly string[],
  observedAt = Date.now()
): AccessRecoveryRuntimeSnapshot {
  const errors: string[] = [];
  try {
    const capabilities = observeRuntimeCapabilities(ns, {
      homeReservedRam,
      reclaimableScripts: managedScripts,
      observedAt,
    });
    const usableByHost = new Map(capabilities.hosts.map((host) => [host.host, host.availableRam]));
    errors.push(...capabilities.warnings);
    const hosts = getRootedServers(ns)
      .sort((a, b) => a.localeCompare(b))
      .map((hostname) => {
        const processes = ns.ps(hostname);
        const tactical = processes.filter((process) => managedScripts.includes(process.filename));
        const activeTacticalThreads = tactical.reduce((total, process) => total + process.threads, 0);
        const activeTacticalScripts = [...new Set(tactical.map((process) => process.filename))].sort();
        const maxRam = ns.getServerMaxRam(hostname);
        const usedRam = ns.getServerUsedRam(hostname);
        const reservedRam = hostname === "home" ? homeReservedRam : 0;
        return Object.freeze({
          hostname,
          maxRam,
          usableRam: usableByHost.get(hostname) ?? 0,
          freeRam: Math.max(0, maxRam - usedRam - reservedRam),
          activeTacticalThreads,
          activeTacticalScripts: Object.freeze(activeTacticalScripts),
        });
      });
    const usableHosts = hosts.filter((host) => host.usableRam > 0);
    const activeHosts = hosts.filter((host) => host.activeTacticalThreads > 0);
    const home = hosts.find((host) => host.hostname === "home");
    const homeManagedRam = ns.ps("home")
      .filter((process) => managedScripts.includes(process.filename))
      .reduce((total, process) => total + ns.getScriptRam(process.filename, "home") * process.threads, 0);
    const homeUsedRam = ns.getServerUsedRam("home");
    const homeNonManagedRam = Math.max(0, homeUsedRam - homeManagedRam);
    const homeMaximumRam = home?.maxRam ?? ns.getServerMaxRam("home");
    const homeReservePreserved =
      homeManagedRam <= Math.max(0, homeMaximumRam - homeNonManagedRam - homeReservedRam) + 1e-9;

    return Object.freeze({
      observedAt,
      rootedHostCount: hosts.length,
      usableHostCount: usableHosts.length,
      usableRam: sum(hosts, (host) => host.usableRam),
      freeRam: sum(hosts, (host) => host.freeRam),
      activeTacticalHostCount: activeHosts.length,
      activeTacticalThreadCount: sum(hosts, (host) => host.activeTacticalThreads),
      activeTacticalHosts: Object.freeze(activeHosts.map((host) => host.hostname)),
      homeReservedRam,
      homeReservePreserved,
      hosts: Object.freeze(hosts),
      errors: Object.freeze(errors),
    });
  } catch (error) {
    errors.push(`Distributed runtime observation failed: ${message(error)}`);
    return Object.freeze({
      observedAt,
      rootedHostCount: 0,
      usableHostCount: 0,
      usableRam: 0,
      freeRam: 0,
      activeTacticalHostCount: 0,
      activeTacticalThreadCount: 0,
      activeTacticalHosts: Object.freeze([]),
      homeReservedRam,
      homeReservePreserved: false,
      hosts: Object.freeze([]),
      errors: Object.freeze(errors),
    });
  }
}

export function createAccessCycleEvidence(
  result: AccessAcquisitionCycleResult,
  before: AccessRecoveryRuntimeSnapshot,
  after: AccessRecoveryRuntimeSnapshot
): Omit<AccessRecoveryEvidenceEntry, "sequence" | "firstObservedAt" | "lastObservedAt" | "repeatCount" | "fingerprint"> {
  const plan = result.planning.acquisition;
  const payload: AccessRecoveryAccessEvidence = Object.freeze({
    kind: "access-cycle",
    cycleId: result.id,
    cycleStatus: result.status,
    observationStatus: result.observation.status,
    singularityAvailable: result.observation.singularityAvailable,
    torStatus: result.observation.torStatus,
    ownedPrograms: Object.freeze([...result.observation.ownedPrograms]),
    plan: Object.freeze({
      id: plan?.id ?? null,
      status: result.planning.status,
      item: plan?.item.name ?? null,
      cost: plan?.cost ?? 0,
      availableMoney: result.planning.availableMoney,
      spendableMoney: result.planning.spendableMoney,
      reserve: result.planning.reserve,
      projectedNewlyRootableHosts: Object.freeze(
        plan?.newlyRootableServers.map((server) => server.hostname) ?? []
      ),
      projectedUsableRamGain: plan?.projectedUsableRamGain ?? 0,
      prerequisiteUsableRamGain: plan?.prerequisiteProjectedRamGain ?? 0,
      observedAt: result.planning.observedAt,
    }),
    validationStatus: result.acquisition?.validation.status ?? "not-attempted",
    validatedAt: result.acquisition?.validation.validatedAt ?? null,
    purchaseStatus: result.acquisition?.status ?? "not-attempted",
    purchaseAttempted: result.acquisition?.purchaseAttempted ?? false,
    ownershipVerified: result.acquisition?.verifiedOwned ?? false,
    rootStatus: result.rootExpansion
      ? result.rootExpansion.failures.length > 0 || result.observationAfterRoot?.status !== "complete"
        ? "partial"
        : "complete"
      : result.acquisition?.status === "purchased"
        ? "pending"
        : "not-run",
    newRootedHosts: Object.freeze(result.rootExpansion?.rootedServers.map((server) => server.hostname) ?? []),
    errors: Object.freeze([...result.errors]),
  });
  return Object.freeze({ payload, before, after });
}

export function createCapacityCycleEvidence(
  result: AccessRuntimeCapacityCycleResult,
  before: AccessRecoveryRuntimeSnapshot,
  after: AccessRecoveryRuntimeSnapshot
): Omit<AccessRecoveryEvidenceEntry, "sequence" | "firstObservedAt" | "lastObservedAt" | "repeatCount" | "fingerprint"> {
  const payload: AccessRecoveryCapacityEvidence = Object.freeze({
    kind: "capacity-cycle",
    cycleStatus: result.status,
    observationStatus: result.observation.status,
    requiredRam: result.plan.requiredRam,
    targetRam: result.plan.targetRam,
    cost: result.plan.cost,
    availableMoney: result.plan.money,
    spendableMoney: result.plan.spendableMoney,
    reserve: result.plan.reserve,
    validationStatus: result.validationStatus,
    purchaseStatus: result.execution?.status ?? "not-attempted",
    purchaseAttempts: result.purchaseAttempts,
    acquiredHostname: result.acquiredHostname,
    acquiredRam: result.acquiredRam,
    errors: Object.freeze([...result.errors]),
  });
  return Object.freeze({ payload, before, after });
}

export class AccessRecoveryEvidenceStore {
  public constructor(
    private readonly ns: NS,
    private readonly filename = ACCESS_RECOVERY_EVIDENCE_FILE,
    private readonly limit = ACCESS_RECOVERY_EVIDENCE_LIMIT
  ) {}

  public read(): AccessRecoveryEvidenceSnapshot {
    const runId = this.currentRunId();
    const empty = emptySnapshot(this.limit, runId);
    let raw = "";
    try {
      raw = this.ns.read(this.filename);
    } catch (error) {
      return Object.freeze({
        ...empty,
        warnings: Object.freeze([`Access evidence read failed: ${message(error)}`]),
      });
    }
    if (!raw.trim()) return empty;
    try {
      const parsed = JSON.parse(raw) as Partial<AccessRecoveryEvidenceSnapshot>;
      if (parsed.version !== 1 || !Array.isArray(parsed.entries)) {
        throw new Error("unsupported or malformed access evidence snapshot");
      }
      if (parsed.runId !== runId) {
        return Object.freeze({
          ...empty,
          warnings: Object.freeze(["Access evidence belongs to a previous BitNode or augmentation run and was ignored."]),
        });
      }
      const entries = parsed.entries
        .filter(isEvidenceEntry)
        .slice(-this.limit)
        .map(freezeEntry);
      return Object.freeze({
        version: 1,
        runId,
        limit: this.limit,
        nextSequence: finiteInteger(parsed.nextSequence, (entries.at(-1)?.sequence ?? 0) + 1),
        droppedCount: finiteInteger(parsed.droppedCount, 0),
        entries: Object.freeze(entries),
        warnings: Object.freeze(
          entries.length === parsed.entries.length ? [] : ["Malformed access evidence entries were ignored."]
        ),
      });
    } catch (error) {
      return Object.freeze({
        ...empty,
        warnings: Object.freeze([`Access evidence is unavailable: ${message(error)}`]),
      });
    }
  }

  public async append(
    evidence: Omit<AccessRecoveryEvidenceEntry, "sequence" | "firstObservedAt" | "lastObservedAt" | "repeatCount" | "fingerprint">
  ): Promise<AccessRecoveryEvidenceSnapshot> {
    const currentHost = this.currentHost();
    if (currentHost !== "home") {
      try {
        const copied = await this.ns.scp(this.filename, currentHost, "home");
        if (!copied) await this.ns.write(this.filename, "", "w");
      } catch {
        await this.ns.write(this.filename, "", "w");
      }
    }
    const current = this.read();
    const observedAt = Math.max(evidence.before.observedAt, evidence.after.observedAt);
    const fingerprint = evidenceFingerprint(evidence.payload);
    const entries = [...current.entries];
    const previous = entries.at(-1);

    if (previous?.fingerprint === fingerprint) {
      entries[entries.length - 1] = freezeEntry({
        sequence: previous.sequence,
        firstObservedAt: previous.firstObservedAt,
        lastObservedAt: observedAt,
        repeatCount: previous.repeatCount + 1,
        fingerprint,
        ...evidence,
      });
    } else {
      entries.push(freezeEntry({
        sequence: current.nextSequence,
        firstObservedAt: observedAt,
        lastObservedAt: observedAt,
        repeatCount: 1,
        fingerprint,
        ...evidence,
      }));
    }

    const droppedNow = Math.max(0, entries.length - this.limit);
    const retained = entries.slice(-this.limit);
    const snapshot: AccessRecoveryEvidenceSnapshot = Object.freeze({
      version: 1,
      runId: this.currentRunId(),
      limit: this.limit,
      nextSequence: previous?.fingerprint === fingerprint
        ? current.nextSequence
        : current.nextSequence + 1,
      droppedCount: current.droppedCount + droppedNow,
      entries: Object.freeze(retained),
      warnings: Object.freeze([]),
    });
    await this.ns.write(this.filename, JSON.stringify(snapshot), "w");
    if (currentHost !== "home") {
      const copied = await this.ns.scp(this.filename, "home", currentHost);
      if (!copied) throw new Error(`Could not synchronize ${this.filename} from ${currentHost} to home.`);
    }
    return snapshot;
  }

  private currentHost(): string {
    try {
      return this.ns.getHostname();
    } catch {
      return "home";
    }
  }

  private currentRunId(): string {
    try {
      const reset = this.ns.getResetInfo();
      return `${reset.currentNode}:${reset.lastNodeReset}:${reset.lastAugReset}`;
    } catch {
      return "unknown-run";
    }
  }
}

function emptySnapshot(limit: number, runId: string): AccessRecoveryEvidenceSnapshot {
  return Object.freeze({
    version: 1,
    runId,
    limit,
    nextSequence: 1,
    droppedCount: 0,
    entries: Object.freeze([]),
    warnings: Object.freeze([]),
  });
}

function evidenceFingerprint(payload: AccessRecoveryEvidencePayload): string {
  if (payload.kind === "capacity-cycle") {
    return JSON.stringify({
      kind: payload.kind,
      cycleStatus: payload.cycleStatus,
      requiredRam: payload.requiredRam,
      targetRam: payload.targetRam,
      validationStatus: payload.validationStatus,
      purchaseStatus: payload.purchaseStatus,
      acquiredHostname: payload.acquiredHostname,
      errors: payload.errors,
    });
  }
  return JSON.stringify({
    kind: payload.kind,
    cycleStatus: payload.cycleStatus,
    observationStatus: payload.observationStatus,
    torStatus: payload.torStatus,
    ownedPrograms: payload.ownedPrograms,
    planStatus: payload.plan.status,
    planId: payload.plan.id,
    item: payload.plan.item,
    projectedHosts: payload.plan.projectedNewlyRootableHosts,
    validationStatus: payload.validationStatus,
    purchaseStatus: payload.purchaseStatus,
    ownershipVerified: payload.ownershipVerified,
    rootStatus: payload.rootStatus,
    newRootedHosts: payload.newRootedHosts,
    errors: payload.errors,
  });
}

function isEvidenceEntry(value: unknown): value is AccessRecoveryEvidenceEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<AccessRecoveryEvidenceEntry>;
  return Number.isInteger(entry.sequence) &&
    typeof entry.firstObservedAt === "number" &&
    typeof entry.lastObservedAt === "number" &&
    typeof entry.fingerprint === "string" &&
    !!entry.payload &&
    (entry.payload.kind === "access-cycle" || entry.payload.kind === "capacity-cycle") &&
    !!entry.before &&
    !!entry.after;
}

function freezeEntry(entry: AccessRecoveryEvidenceEntry): AccessRecoveryEvidenceEntry {
  return Object.freeze({
    ...entry,
    payload: Object.freeze(entry.payload),
    before: Object.freeze(entry.before),
    after: Object.freeze(entry.after),
  });
}

function finiteInteger(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : fallback;
}

function sum<T>(items: readonly T[], select: (item: T) => number): number {
  return items.reduce((total, item) => total + select(item), 0);
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
