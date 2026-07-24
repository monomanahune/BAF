import type {
  AccessRuntimeCapacityObservation,
  AccessRuntimeCapacityPlan,
} from "./access-runtime-capacity";
import type {
  AccessRecoveryAccessEvidence,
  AccessRecoveryCapacityEvidence,
  AccessRecoveryEvidenceEntry,
  AccessRecoveryEvidenceSnapshot,
  AccessRecoveryPlanEvidence,
  AccessRecoveryRuntimeSnapshot,
} from "./access-recovery-evidence";

export type AccessRecoveryOperatorStatus =
  | "DISABLED"
  | "OBSERVATION_UNAVAILABLE"
  | "TOR_REQUIRED"
  | "WAITING_FOR_MONEY"
  | "WAITING_FOR_RUNTIME_CAPACITY"
  | "PLAN_AVAILABLE"
  | "PLAN_STALE"
  | "VALIDATION_FAILED"
  | "PURCHASE_ATTEMPTED"
  | "PURCHASE_FAILED"
  | "OWNERSHIP_VERIFIED"
  | "ROOT_EXPANSION_PENDING"
  | "ROOT_EXPANSION_COMPLETE"
  | "NO_USEFUL_ACQUISITION"
  | "LIVE_VALIDATION_READY";

export type AccessRecoveryLiveValidationState =
  | "NOT_READY"
  | "READY_TO_OBSERVE"
  | "EVIDENCE_CANDIDATE_OPERATOR_REVIEW_REQUIRED";

export interface AccessRecoveryHostIntegration {
  readonly hostname: string;
  readonly status: "active" | "eligible-deferred" | "not-usable";
  readonly reason: string;
}

export interface AccessRecoveryDiagnosticInput {
  readonly now: number;
  readonly implementationAvailable: boolean;
  readonly automaticPurchaseEnabled: boolean;
  readonly access: Readonly<{
    observationStatus: string;
    singularityAvailable: boolean;
    plan: AccessRecoveryPlanEvidence | null;
    explanation: string;
    errors: readonly string[];
  }>;
  readonly capacityObservation: AccessRuntimeCapacityObservation;
  readonly capacityPlan: AccessRuntimeCapacityPlan;
  readonly evidence: AccessRecoveryEvidenceSnapshot;
  readonly runtime: AccessRecoveryRuntimeSnapshot;
  readonly autopilotHost: string | null;
  readonly accessRuntimeHost: string | null;
  readonly capacityRuntimeHost: string | null;
  readonly minimumTacticalWorkerRam: number;
}

export interface AccessRecoveryDiagnostic {
  readonly status: AccessRecoveryOperatorStatus;
  readonly implementationAvailable: boolean;
  readonly liveValidationState: AccessRecoveryLiveValidationState;
  readonly liveValidationAcquired: false;
  readonly planAgeMs: number | null;
  readonly validationStatus: string;
  readonly purchaseStatus: string;
  readonly rootExpansionStatus: string;
  readonly newRootedHosts: readonly string[];
  readonly runtime: AccessRecoveryRuntimeSnapshot;
  readonly accessRuntimeHost: string | null;
  readonly capacityRuntimeHost: string | null;
  readonly runtimeHostAvailability: string;
  readonly blockingReason: string;
  readonly hostIntegration: readonly AccessRecoveryHostIntegration[];
  readonly latestAccessEvidence: AccessRecoveryAccessEvidence | null;
  readonly latestCapacityEvidence: AccessRecoveryCapacityEvidence | null;
  readonly acquisitionEvidence: AccessRecoveryAccessEvidence | null;
  readonly acquisitionBefore: AccessRecoveryRuntimeSnapshot | null;
  readonly acquisitionAfter: AccessRecoveryRuntimeSnapshot | null;
  readonly transitions: readonly string[];
}

export function resolveAccessRecoveryDiagnostic(
  input: AccessRecoveryDiagnosticInput
): AccessRecoveryDiagnostic {
  const latestAccessEntry = findLatest(input.evidence.entries, "access-cycle");
  const latestCapacityEntry = findLatest(input.evidence.entries, "capacity-cycle");
  const acquisitionEntry = [...input.evidence.entries].reverse().find((entry) =>
    entry.payload.kind === "access-cycle" &&
    (entry.payload.purchaseAttempted || entry.payload.purchaseStatus === "purchased")
  ) ?? null;
  const latestAccess = accessPayload(latestAccessEntry);
  const latestCapacity = capacityPayload(latestCapacityEntry);
  const acquisition = accessPayload(acquisitionEntry);
  const newRootedHosts = acquisition?.newRootedHosts ?? [];
  const hostIntegration = assessHostIntegration(
    newRootedHosts,
    input.runtime,
    input.minimumTacticalWorkerRam
  );
  const activeNewHostCount = hostIntegration.filter((host) => host.status === "active").length;
  const capacityIncreased = acquisitionEntry
    ? acquisitionEntry.after.usableHostCount > acquisitionEntry.before.usableHostCount ||
      acquisitionEntry.after.usableRam > acquisitionEntry.before.usableRam
    : false;
  const technicalEvidenceCandidate = !!acquisition &&
    input.access.observationStatus === "complete" &&
    acquisition.purchaseStatus === "purchased" &&
    acquisition.ownershipVerified &&
    acquisition.rootStatus === "complete" &&
    newRootedHosts.length > 0 &&
    capacityIncreased &&
    activeNewHostCount > 0 &&
    input.runtime.homeReservePreserved;
  const canObserveLiveTransition = input.implementationAvailable &&
    input.autopilotHost !== null &&
    input.accessRuntimeHost !== null &&
    input.access.singularityAvailable &&
    input.access.plan !== null &&
    (input.access.plan.status === "planned" || input.access.plan.status === "waiting-for-budget");
  const liveValidationState: AccessRecoveryLiveValidationState = technicalEvidenceCandidate
    ? "EVIDENCE_CANDIDATE_OPERATOR_REVIEW_REQUIRED"
    : canObserveLiveTransition
      ? "READY_TO_OBSERVE"
      : "NOT_READY";
  const status = resolveStatus(input, latestAccess, acquisition, technicalEvidenceCandidate);
  const runtimeHost = input.capacityObservation.runningHost ??
    input.capacityObservation.hosts
      .filter((host) => host.freeRam >= input.capacityObservation.requiredRam)
      .sort((a, b) => a.hostname.localeCompare(b.hostname))[0]?.hostname ??
    null;
  const blockingReason = resolveBlockingReason(input, status, hostIntegration);

  return Object.freeze({
    status,
    implementationAvailable: input.implementationAvailable,
    liveValidationState,
    liveValidationAcquired: false,
    planAgeMs: input.access.plan
      ? Math.max(0, input.now - input.access.plan.observedAt)
      : null,
    validationStatus: acquisition?.validationStatus ?? latestAccess?.validationStatus ?? "not-attempted",
    purchaseStatus: acquisition?.purchaseStatus ?? latestAccess?.purchaseStatus ?? "not-attempted",
    rootExpansionStatus: acquisition?.rootStatus ?? latestAccess?.rootStatus ?? "not-run",
    newRootedHosts: Object.freeze([...newRootedHosts]),
    runtime: input.runtime,
    accessRuntimeHost: input.accessRuntimeHost,
    capacityRuntimeHost: input.capacityRuntimeHost,
    runtimeHostAvailability: runtimeHost
      ? `${input.capacityObservation.requiredRam}GB runtime can use ${runtimeHost}.`
      : `${input.capacityObservation.requiredRam}GB runtime has no currently eligible free host.`,
    blockingReason,
    hostIntegration: Object.freeze(hostIntegration),
    latestAccessEvidence: latestAccess,
    latestCapacityEvidence: latestCapacity,
    acquisitionEvidence: acquisition,
    acquisitionBefore: acquisitionEntry?.before ?? null,
    acquisitionAfter: acquisitionEntry?.after ?? null,
    transitions: Object.freeze(renderTransitions(input.evidence.entries)),
  });
}

function resolveStatus(
  input: AccessRecoveryDiagnosticInput,
  latestAccess: AccessRecoveryAccessEvidence | null,
  acquisition: AccessRecoveryAccessEvidence | null,
  technicalEvidenceCandidate: boolean
): AccessRecoveryOperatorStatus {
  if (!input.automaticPurchaseEnabled) return "DISABLED";
  if (!input.implementationAvailable) return "OBSERVATION_UNAVAILABLE";
  if (technicalEvidenceCandidate) return "LIVE_VALIDATION_READY";
  if (latestAccess?.validationStatus === "stale" || latestAccess?.validationStatus === "not-applicable") {
    return "PLAN_STALE";
  }
  if (latestAccess?.purchaseStatus === "validation-failed" || latestAccess?.purchaseStatus === "capability-unavailable") {
    return "VALIDATION_FAILED";
  }
  if (latestAccess?.purchaseStatus === "purchase-refused" ||
    latestAccess?.purchaseStatus === "verification-failed" ||
    latestAccess?.purchaseStatus === "failed") {
    return "PURCHASE_FAILED";
  }
  if (latestAccess?.purchaseAttempted && !latestAccess.ownershipVerified) return "PURCHASE_ATTEMPTED";
  if (acquisition?.ownershipVerified && acquisition.rootStatus === "pending") return "ROOT_EXPANSION_PENDING";
  if (acquisition?.ownershipVerified && acquisition.rootStatus === "complete") return "ROOT_EXPANSION_COMPLETE";
  if (acquisition?.ownershipVerified) return "OWNERSHIP_VERIFIED";
  if (!input.accessRuntimeHost) return "WAITING_FOR_RUNTIME_CAPACITY";
  if (input.access.observationStatus !== "complete") return "OBSERVATION_UNAVAILABLE";
  if (input.access.plan?.status === "waiting-for-budget") return "WAITING_FOR_MONEY";
  if (input.access.plan?.status === "planned") {
    return input.access.plan.item === "TOR Router" ? "TOR_REQUIRED" : "PLAN_AVAILABLE";
  }
  return "NO_USEFUL_ACQUISITION";
}

function resolveBlockingReason(
  input: AccessRecoveryDiagnosticInput,
  status: AccessRecoveryOperatorStatus,
  integration: readonly AccessRecoveryHostIntegration[]
): string {
  if (status === "DISABLED") return "Automatic access acquisition is disabled by configuration.";
  if (status === "OBSERVATION_UNAVAILABLE") {
    return input.access.errors.join("; ") ||
      "Required implementation or Singularity observation is unavailable.";
  }
  if (status === "WAITING_FOR_RUNTIME_CAPACITY") return input.capacityPlan.reason;
  if (status === "WAITING_FOR_MONEY") return input.access.explanation;
  if (status === "PLAN_STALE" || status === "VALIDATION_FAILED" || status === "PURCHASE_FAILED") {
    return input.evidence.entries.at(-1)?.payload.errors.join("; ") || "See the latest bounded evidence entry.";
  }
  const deferred = integration.filter((host) => host.status !== "active");
  if (deferred.length > 0) return deferred.map((host) => `${host.hostname}: ${host.reason}`).join("; ");
  if (status === "NO_USEFUL_ACQUISITION") return input.access.explanation;
  return "none";
}

function assessHostIntegration(
  hostnames: readonly string[],
  runtime: AccessRecoveryRuntimeSnapshot,
  minimumWorkerRam: number
): readonly AccessRecoveryHostIntegration[] {
  return hostnames.map((hostname) => {
    const host = runtime.hosts.find((entry) => entry.hostname === hostname);
    if (!host) {
      return Object.freeze({
        hostname,
        status: "not-usable" as const,
        reason: "host is not present in the current rooted runtime observation",
      });
    }
    if (host.activeTacticalThreads > 0) {
      return Object.freeze({
        hostname,
        status: "active" as const,
        reason: `${host.activeTacticalThreads} tactical thread(s) are active through the normal allocation pipeline`,
      });
    }
    if (host.maxRam + 1e-9 < minimumWorkerRam) {
      return Object.freeze({
        hostname,
        status: "not-usable" as const,
        reason: `host RAM ${host.maxRam}GB is below the minimum tactical worker requirement ${minimumWorkerRam}GB`,
      });
    }
    if (host.usableRam + 1e-9 < minimumWorkerRam) {
      return Object.freeze({
        hostname,
        status: "eligible-deferred" as const,
        reason: "host is rooted but its current usable slice is below the worker requirement",
      });
    }
    if (runtime.activeTacticalThreadCount === 0) {
      return Object.freeze({
        hostname,
        status: "eligible-deferred" as const,
        reason: "no allocatable tactical work is active in the current observation",
      });
    }
    const atomicBatchActive = runtime.hosts.some((entry) =>
      entry.activeTacticalScripts.some((script) =>
        ["hack-once.js", "grow-once.js", "weaken-once.js"].includes(script)
      )
    );
    return Object.freeze({
      hostname,
      status: "eligible-deferred" as const,
      reason: atomicBatchActive
        ? "current atomic batch is already running; allocation is deferred to the next tactical cycle"
        : "host is eligible and allocation is deferred to the next tactical cycle",
    });
  });
}

function renderTransitions(entries: readonly AccessRecoveryEvidenceEntry[]): readonly string[] {
  return entries.slice(-12).map((entry) => {
    if (entry.payload.kind === "capacity-cycle") {
      return `#${entry.sequence} capacity ${entry.payload.cycleStatus} validation=${entry.payload.validationStatus} purchase=${entry.payload.purchaseStatus} host=${entry.payload.acquiredHostname ?? "none"} repeats=${entry.repeatCount}`;
    }
    return `#${entry.sequence} access ${entry.payload.cycleStatus} plan=${entry.payload.plan.status}:${entry.payload.plan.item ?? "none"} validation=${entry.payload.validationStatus} purchase=${entry.payload.purchaseStatus} root=${entry.payload.rootStatus} rooted=${entry.payload.newRootedHosts.join(",") || "none"} hosts=${entry.before.usableHostCount}->${entry.after.usableHostCount} ram=${entry.before.usableRam.toFixed(2)}->${entry.after.usableRam.toFixed(2)}GB repeats=${entry.repeatCount}`;
  });
}

function findLatest(
  entries: readonly AccessRecoveryEvidenceEntry[],
  kind: AccessRecoveryEvidenceEntry["payload"]["kind"]
): AccessRecoveryEvidenceEntry | null {
  return [...entries].reverse().find((entry) => entry.payload.kind === kind) ?? null;
}

function accessPayload(entry: AccessRecoveryEvidenceEntry | null): AccessRecoveryAccessEvidence | null {
  return entry?.payload.kind === "access-cycle" ? entry.payload : null;
}

function capacityPayload(entry: AccessRecoveryEvidenceEntry | null): AccessRecoveryCapacityEvidence | null {
  return entry?.payload.kind === "capacity-cycle" ? entry.payload : null;
}
