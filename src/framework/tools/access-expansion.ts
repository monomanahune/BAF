import type { NS } from "@ns";
import { getRootedServers } from "../common/network";
import {
  resolveAccessRecoveryDiagnostic,
  type AccessRecoveryDiagnostic,
} from "../progression/access-recovery-diagnostic";
import {
  AccessRecoveryEvidenceStore,
  observeAccessRecoveryRuntime,
} from "../progression/access-recovery-evidence";
import { ACCESS_PROGRAMS } from "../progression/access-program";
import { AccessRuntimeCapacityRepository } from "../progression/access-runtime-capacity-repository";
import { planAccessRuntimeCapacity } from "../progression/access-runtime-capacity";
import {
  FUNCTIONAL_RECOVERY_ACCESS_CAPACITY_CONFIGURATION,
  FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION,
  FUNCTIONAL_RECOVERY_TACTICAL_SCRIPTS,
} from "../progression/functional-recovery-config";

const REQUIRED_IMPLEMENTATION = Object.freeze([
  "autopilot-v2.js",
  "access-runtime.js",
  "access-capacity-runtime.js",
  "framework/progression/access-acquisition-engine.js",
  "framework/engines/root-engine.js",
]);

export async function main(ns: NS): Promise<void> {
  const reserveArgument = ns.args.find((argument) => Number.isFinite(Number(argument)) && !String(argument).startsWith("--"));
  const reserve = finiteNonNegative(
    reserveArgument === undefined
      ? FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION.financialReserve
      : Number(reserveArgument)
  );
  const watchMs = flagNumber(ns.args, "--watch=", 0);
  const historyLimit = Math.max(0, Math.floor(flagNumber(ns.args, "--history=", 12)));

  do {
    const lines = buildDiagnosticLines(ns, reserve, historyLimit);
    if (watchMs > 0) {
      ns.clearLog();
      for (const line of lines) ns.print(line);
      await ns.sleep(Math.max(1_000, watchMs));
    } else {
      for (const line of lines) ns.tprint(line);
    }
  } while (watchMs > 0);
}

export function buildDiagnosticLines(
  ns: NS,
  reserve: number,
  historyLimit = 12,
  now = Date.now()
): readonly string[] {
  const evidence = new AccessRecoveryEvidenceStore(ns).read();
  const latestAccess = [...evidence.entries].reverse().find((entry) => entry.payload.kind === "access-cycle");
  const access = latestAccess?.payload.kind === "access-cycle" ? latestAccess.payload : null;
  const accessRuntimeHost = runningHost(ns, "access-runtime.js");
  const ownedPrograms = ACCESS_PROGRAMS.filter((program) => safeFileExists(ns, program));
  const torOwned = safeTorOwned(ns);
  const availableMoney = safeMoney(ns);
  const capacityRepository = new AccessRuntimeCapacityRepository(ns);
  const capacityObservation = capacityRepository.observe(
    "access-runtime.js",
    FUNCTIONAL_RECOVERY_ACCESS_CAPACITY_CONFIGURATION.homeReservedRam,
    now
  );
  const capacityPlan = planAccessRuntimeCapacity(capacityObservation, {
    automaticPurchaseEnabled: FUNCTIONAL_RECOVERY_ACCESS_CAPACITY_CONFIGURATION.automaticPurchaseEnabled,
    financialReserve: reserve,
    maximumPurchaseCost: FUNCTIONAL_RECOVERY_ACCESS_CAPACITY_CONFIGURATION.maximumPurchaseCost,
    hostnamePrefix: FUNCTIONAL_RECOVERY_ACCESS_CAPACITY_CONFIGURATION.hostnamePrefix,
  });
  const runtime = observeAccessRecoveryRuntime(
    ns,
    FUNCTIONAL_RECOVERY_ACCESS_CAPACITY_CONFIGURATION.homeReservedRam,
    FUNCTIONAL_RECOVERY_TACTICAL_SCRIPTS,
    now
  );
  const implementationAvailable = REQUIRED_IMPLEMENTATION.every((script) => ns.fileExists(script, "home"));
  const diagnostic = resolveAccessRecoveryDiagnostic({
    now,
    implementationAvailable,
    automaticPurchaseEnabled: FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION.automaticPurchaseEnabled,
    access: Object.freeze({
      observationStatus: access?.observationStatus ?? (accessRuntimeHost ? "pending" : "unavailable"),
      singularityAvailable: access?.singularityAvailable ?? false,
      plan: access?.plan ?? null,
      explanation: access
        ? `Latest access cycle=${access.cycleStatus}; plan=${access.plan.status}.`
        : "No access-runtime observation has been persisted yet.",
      errors: access?.errors ?? Object.freeze([]),
    }),
    capacityObservation,
    capacityPlan,
    evidence,
    runtime,
    autopilotHost: runningHost(ns, "autopilot-v2.js"),
    accessRuntimeHost,
    capacityRuntimeHost: runningHost(ns, "access-capacity-runtime.js"),
    minimumTacticalWorkerRam: minimumWorkerRam(ns),
  });
  return renderDiagnostic(
    diagnostic,
    Object.freeze({ torOwned, ownedPrograms, availableMoney, reserve }),
    capacityPlan,
    evidence.warnings,
    historyLimit
  );
}

function renderDiagnostic(
  diagnostic: AccessRecoveryDiagnostic,
  current: Readonly<{
    torOwned: boolean;
    ownedPrograms: readonly string[];
    availableMoney: number;
    reserve: number;
  }>,
  capacityPlan: ReturnType<typeof planAccessRuntimeCapacity>,
  evidenceWarnings: readonly string[],
  historyLimit: number
): readonly string[] {
  const plan = diagnostic.latestAccessEvidence?.plan ?? null;
  const owned = [
    ...(current.torOwned ? ["TOR Router"] : []),
    ...current.ownedPrograms,
  ];
  const missing = [
    ...(!current.torOwned ? ["TOR Router"] : []),
    ...ACCESS_PROGRAMS.filter((program) => !current.ownedPrograms.includes(program)),
  ];
  const before = diagnostic.acquisitionBefore;
  const after = diagnostic.acquisitionAfter;
  const integrationSummary = diagnostic.hostIntegration.length > 0
    ? diagnostic.hostIntegration.map((host) => `${host.hostname}:${host.status}`)
    : ["none"];
  const lines = [
    "=== Functional Recovery Slice 2 — Access and Root Expansion ===",
    `[SLICE2][STATUS] ${diagnostic.status}`,
    `[SLICE2][IMPLEMENTATION] available=${diagnostic.implementationAvailable}`,
    `[SLICE2][CAPABILITIES] owned=${owned.join(",") || "none"} missing=${missing.join(",") || "none"} singularity=${diagnostic.latestAccessEvidence?.singularityAvailable ? "available" : "unavailable-or-not-yet-observed"}`,
    `[SLICE2][PLAN] id=${plan?.id ?? "none"} status=${plan?.status ?? "not-observed"} next=${plan?.item ?? "none"} cost=${plan?.cost ?? 0} age=${diagnostic.planAgeMs ?? "n/a"}ms`,
    `[SLICE2][BUDGET] available=${current.availableMoney} reserve=${current.reserve} spendable=${Math.max(0, current.availableMoney - current.reserve)}`,
    `[SLICE2][PROJECTED] newlyRootable=${plan?.projectedNewlyRootableHosts.join(",") || "none"} usableRam=${plan?.projectedUsableRamGain ?? 0}GB bridgeRam=${plan?.prerequisiteUsableRamGain ?? 0}GB`,
    `[SLICE2][VALIDATION] status=${diagnostic.validationStatus} plan=${diagnostic.acquisitionEvidence?.plan.id ?? "none"} at=${diagnostic.acquisitionEvidence?.validatedAt ?? "n/a"}`,
    `[SLICE2][PURCHASE] ${diagnostic.purchaseStatus}`,
    `[SLICE2][ROOT] ${diagnostic.rootExpansionStatus} newHosts=${diagnostic.newRootedHosts.join(",") || "none"}`,
    `[SLICE2][RUNTIME-HOST] ${diagnostic.runtimeHostAvailability}`,
    `[SLICE2][ACCESS-RUNTIME] state=${diagnostic.accessRuntimeHost ? "running" : "not-running"} host=${diagnostic.accessRuntimeHost ?? "none"}`,
    `[SLICE2][CAPACITY-RUNTIME] state=${diagnostic.capacityRuntimeHost ? "running" : "not-running"} host=${diagnostic.capacityRuntimeHost ?? "none"} plan=${capacityPlan.status} target=${capacityPlan.targetRam}GB cost=${capacityPlan.cost}`,
    `[SLICE2][DISTRIBUTED] rooted=${diagnostic.runtime.rootedHostCount} usableHosts=${diagnostic.runtime.usableHostCount} usableRam=${diagnostic.runtime.usableRam.toFixed(2)}GB freeRam=${diagnostic.runtime.freeRam.toFixed(2)}GB activeHosts=${diagnostic.runtime.activeTacticalHostCount} activeThreads=${diagnostic.runtime.activeTacticalThreadCount}`,
    `[SLICE2][HOME-RESERVE] configured=${diagnostic.runtime.homeReservedRam}GB preserved=${diagnostic.runtime.homeReservePreserved}`,
    `[SLICE2][BLOCKING] ${diagnostic.blockingReason}`,
    `[SLICE2][LIVE-READINESS] ${diagnostic.liveValidationState}`,
    `[SLICE2][LIVE-VALIDATED] NO — a PASS still requires operator-confirmed BN2 evidence with no manual Slice 2 intervention.`,
  ];
  if (before && after) {
    lines.push(
      `[SLICE2][BEFORE] rooted=${before.rootedHostCount} usableHosts=${before.usableHostCount} usableRam=${before.usableRam.toFixed(2)}GB activeHosts=${before.activeTacticalHostCount} activeThreads=${before.activeTacticalThreadCount}`,
      `[SLICE2][AFTER-ROOT] rooted=${after.rootedHostCount} usableHosts=${after.usableHostCount} usableRam=${after.usableRam.toFixed(2)}GB activeHosts=${after.activeTacticalHostCount} activeThreads=${after.activeTacticalThreadCount}`,
      `[SLICE2][NEW-HOST-INTEGRATION] ${integrationSummary.join(" ")}`
    );
  }
  for (const host of diagnostic.hostIntegration) {
    lines.push(`[SLICE2][HOST] ${host.hostname} status=${host.status} reason=${host.reason}`);
  }
  for (const transition of diagnostic.transitions.slice(-historyLimit)) {
    lines.push(`[SLICE2][TRANSITION] ${transition}`);
  }
  for (const warning of evidenceWarnings) {
    lines.push(`[SLICE2][WARN] ${warning}`);
  }
  for (const error of [...(diagnostic.latestAccessEvidence?.errors ?? []), ...diagnostic.runtime.errors]) {
    lines.push(`[SLICE2][ERROR] ${error}`);
  }
  return Object.freeze(lines);
}

function safeFileExists(ns: NS, filename: string): boolean {
  try {
    return ns.fileExists(filename, "home");
  } catch {
    return false;
  }
}

function safeTorOwned(ns: NS): boolean {
  try {
    return ns.scan("home").includes("darkweb");
  } catch {
    return false;
  }
}

function safeMoney(ns: NS): number {
  try {
    const money = ns.getServerMoneyAvailable("home");
    return Number.isFinite(money) && money >= 0 ? money : 0;
  } catch {
    return 0;
  }
}

function runningHost(ns: NS, script: string): string | null {
  try {
    return getRootedServers(ns)
      .sort((a, b) => a.localeCompare(b))
      .find((host) => ns.ps(host).some((process) => process.filename === script)) ?? null;
  } catch {
    return null;
  }
}

function minimumWorkerRam(ns: NS): number {
  const costs = FUNCTIONAL_RECOVERY_TACTICAL_SCRIPTS
    .filter((script) => ns.fileExists(script, "home"))
    .map((script) => ns.getScriptRam(script, "home"))
    .filter((cost) => Number.isFinite(cost) && cost > 0);
  return costs.length > 0 ? Math.min(...costs) : Number.POSITIVE_INFINITY;
}

function flagNumber(args: readonly (string | number | boolean)[], prefix: string, fallback: number): number {
  const raw = args.find((argument) => String(argument).startsWith(prefix));
  if (raw === undefined) return fallback;
  const value = Number(String(raw).slice(prefix.length));
  return Number.isFinite(value) ? value : fallback;
}

function finiteNonNegative(value: number): number {
  return Number.isFinite(value) && value >= 0 ? value : 0;
}
