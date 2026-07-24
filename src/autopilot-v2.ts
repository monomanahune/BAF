import type { NS } from "@ns";
import {
  hasRicherTacticalCapability,
  observeRuntimeCapabilities,
  type RuntimeCapabilitySet,
} from "./framework/context/runtime-capability";
import {
  selectTargetExecutionDecision,
  type TargetExecutionDecision,
} from "./framework/decision/target-execution-decision";
import { EarlyGameRuntimeCoordinator } from "./framework/early-game/early-game-runtime-coordinator";
import { createDefaultEarlyGameRuntimeConfiguration } from "./framework/early-game/early-game-runtime-model";
import { runMoneyManager, type MoneyManagerResult } from "./framework/managers/money-manager";
import {
  allocateRuntimeRam,
  stopManagedRuntimeScripts,
  stopManagedRuntimeScriptsOnHost,
} from "./framework/managers/runtime-manager";
import {
  ensureOptionalRuntime,
  type OptionalRuntimeResult,
} from "./framework/managers/optional-runtime-manager";
import { runXpManager, type XpManagerResult } from "./framework/managers/xp-manager";
import {
  FUNCTIONAL_RECOVERY_ACCESS_CAPACITY_CONFIGURATION,
  FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION,
  FUNCTIONAL_RECOVERY_TACTICAL_SCRIPTS,
} from "./framework/progression/functional-recovery-config";
import type { RamPolicy } from "./framework/scheduler/ram-allocator";
import { mergeRamBudgets } from "./framework/scheduler/ram-allocator";
import { determineRunState } from "./framework/state/run-state-machine";
import { RunPhase, type RunState } from "./framework/state/run-state";

const HOME_RESERVED_RAM = 32;
const NORMAL_TACTICAL_LOOP_MS = 60_000;
const BATCH_TACTICAL_LOOP_MS = 5_000;
const PREPARE_TACTICAL_LOOP_MS = 5_000;
const TARGET_IMPROVEMENT_RATIO = 0.15;
const METRIC_DIAGNOSTIC_INTERVAL_MS = 60_000;
const ACCESS_RUNTIME_SUPERVISION_INTERVAL_MS = 30_000;
const ACCESS_RUNTIME_SCRIPT = "access-runtime.js";
const ACCESS_CAPACITY_RUNTIME_SCRIPT = "access-capacity-runtime.js";
const ACCESS_RUNTIME_DEPENDENCIES = Object.freeze([
  "framework/managers/access-acquisition-manager.js",
  "framework/progression/access-capability-repository.js",
  "framework/progression/access-acquisition-engine.js",
  "framework/progression/access-program.js",
  "framework/progression/access-recovery-diagnostic.js",
  "framework/progression/access-recovery-evidence.js",
  "framework/progression/access-runtime-capacity-repository.js",
  "framework/progression/access-runtime-capacity.js",
  "framework/progression/functional-recovery-config.js",
  "framework/engines/root-engine.js",
  "framework/context/runtime-capability.js",
  "framework/common/network.js",
  "framework/tools/access-expansion.js",
]);
const ACCESS_CAPACITY_RUNTIME_DEPENDENCIES = Object.freeze([
  "framework/managers/access-runtime-capacity-manager.js",
  "framework/progression/access-runtime-capacity-repository.js",
  "framework/progression/access-runtime-capacity.js",
  "framework/progression/access-recovery-evidence.js",
  "framework/progression/functional-recovery-config.js",
  "framework/infrastructure/purchased-server-executor.js",
  "framework/context/runtime-capability.js",
  "framework/common/network.js",
]);
const RECOVERY_SLICE = "Slice 2 - Access and Root Expansion";
const MANAGED_SCRIPTS = [...FUNCTIONAL_RECOVERY_TACTICAL_SCRIPTS];

export async function main(ns: NS): Promise<void> {
  disableNoisyLogs(ns);

  const earlyGame = new EarlyGameRuntimeCoordinator(
    ns,
    createDefaultEarlyGameRuntimeConfiguration({ homeReserve: HOME_RESERVED_RAM })
  );
  let lastSignature = "";
  let lastDiagnosticSignature = "";
  let lastMetricDiagnosticAt = 0;
  let previousMoneyDecision: TargetExecutionDecision | null = null;
  let previousXpDecision: TargetExecutionDecision | null = null;
  let lastMoneyExecution: MoneyManagerResult | null = null;
  let lastXpExecution: XpManagerResult | null = null;
  let lastAccessRuntimeCheckAt = 0;
  let lastAccessRuntime: OptionalRuntimeResult | null = null;
  let lastAccessCapacityRuntime: OptionalRuntimeResult | null = null;

  while (true) {
    const runState = determineRunState(ns);
    const policy = createTacticalPolicy(runState);
    const initialAllocation = allocateRuntimeRam(ns, policy, MANAGED_SCRIPTS);
    const initialCapabilities = observeRuntimeCapabilities(ns, {
      homeReservedRam: HOME_RESERVED_RAM,
      reclaimableScripts: MANAGED_SCRIPTS,
    });
    const earlyResult = await earlyGame.runIfEarlyGame({
      richerTacticalRuntimeAvailable: hasRicherTacticalCapability(initialCapabilities, {
        money: initialAllocation.money.ram,
        xp: initialAllocation.xp.ram,
      }),
    });
    ns.print(
      `[EARLY] status=${earlyResult.status} profile=${earlyResult.profileResolution.selectedProfile?.id ?? "none"} ` +
      `target=${earlyResult.targetResult?.selectedTarget ?? "none"} threads=${earlyResult.deploymentPlan?.totalThreads ?? 0}`
    );
    if (earlyResult.status !== "normal-runtime-reached") {
      await ns.sleep(60_000);
      continue;
    }

    const accessNow = Date.now();
    const accessRecoveryPending = lastAccessRuntime === null ||
      lastAccessRuntime.status === "unavailable" ||
      lastAccessRuntime.status === "reclaim-required";
    if (accessRecoveryPending || accessNow - lastAccessRuntimeCheckAt >= ACCESS_RUNTIME_SUPERVISION_INTERVAL_MS) {
      lastAccessRuntimeCheckAt = accessNow;
      try {
        lastAccessRuntime = await ensureOptionalRuntime(ns, {
          script: ACCESS_RUNTIME_SCRIPT,
          dependencies: ACCESS_RUNTIME_DEPENDENCIES,
          args: [],
          homeReservedRam: HOME_RESERVED_RAM,
          allowExternalHosts: true,
          reclaimableScripts: MANAGED_SCRIPTS,
          explanation: `Access observation every ${FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION.observationIntervalMs}ms; at most one purchase per cycle with reserve ${FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION.financialReserve}.`,
        });
        if (lastAccessRuntime.status === "reclaim-required" && lastAccessRuntime.host) {
          stopManagedRuntimeScriptsOnHost(ns, lastAccessRuntime.host, MANAGED_SCRIPTS);
          lastAccessRuntime = await ensureOptionalRuntime(ns, {
            script: ACCESS_RUNTIME_SCRIPT,
            dependencies: ACCESS_RUNTIME_DEPENDENCIES,
            args: [],
            homeReservedRam: HOME_RESERVED_RAM,
            allowExternalHosts: true,
            reclaimableScripts: MANAGED_SCRIPTS,
            explanation: `Access runtime launched after reclaiming one eligible tactical host; cadence=${FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION.observationIntervalMs}ms reserve=${FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION.financialReserve}.`,
          });
        }
      } catch (error) {
        lastAccessRuntime = Object.freeze({
          script: ACCESS_RUNTIME_SCRIPT,
          status: "failed",
          ramCost: ns.getScriptRam(ACCESS_RUNTIME_SCRIPT, "home"),
          host: null,
          explanation: `Access runtime supervision failed: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
      if (lastAccessRuntime.status === "unavailable") {
        try {
          lastAccessCapacityRuntime = await ensureOptionalRuntime(ns, {
            script: ACCESS_CAPACITY_RUNTIME_SCRIPT,
            dependencies: ACCESS_CAPACITY_RUNTIME_DEPENDENCIES,
            args: [HOME_RESERVED_RAM],
            homeReservedRam: HOME_RESERVED_RAM,
            allowExternalHosts: true,
            explanation: `Capacity prerequisite runtime launched; it will preserve ${FUNCTIONAL_RECOVERY_ACCESS_CAPACITY_CONFIGURATION.financialReserve}, buy at most one exact-fit server, verify it, and stop.`,
          });
        } catch (error) {
          lastAccessCapacityRuntime = Object.freeze({
            script: ACCESS_CAPACITY_RUNTIME_SCRIPT,
            status: "failed",
            ramCost: ns.getScriptRam(ACCESS_CAPACITY_RUNTIME_SCRIPT, "home"),
            host: null,
            explanation: `Access capacity runtime supervision failed: ${error instanceof Error ? error.message : String(error)}`,
          });
        }
      } else {
        lastAccessCapacityRuntime = null;
      }
      ns.print(`[ACCESS][RUNTIME] status=${lastAccessRuntime.status} host=${lastAccessRuntime.host ?? "none"} ram=${lastAccessRuntime.ramCost}GB reserve=${FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION.financialReserve} cadence=${FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION.observationIntervalMs}ms cooldown=${FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION.attemptCooldownMs}ms | ${lastAccessRuntime.explanation}`);
      if (lastAccessCapacityRuntime) {
        ns.print(`[ACCESS][CAPACITY][RUNTIME] status=${lastAccessCapacityRuntime.status} host=${lastAccessCapacityRuntime.host ?? "none"} ram=${lastAccessCapacityRuntime.ramCost}GB reserve=${FUNCTIONAL_RECOVERY_ACCESS_CAPACITY_CONFIGURATION.financialReserve} cadence=${FUNCTIONAL_RECOVERY_ACCESS_CAPACITY_CONFIGURATION.observationIntervalMs}ms cooldown=${FUNCTIONAL_RECOVERY_ACCESS_CAPACITY_CONFIGURATION.attemptCooldownMs}ms | ${lastAccessCapacityRuntime.explanation}`);
      }
    }

    const allocation = allocateRuntimeRam(ns, policy, MANAGED_SCRIPTS);
    const capabilities = observeRuntimeCapabilities(ns, {
      homeReservedRam: HOME_RESERVED_RAM,
      reclaimableScripts: MANAGED_SCRIPTS,
    });
    const observedMoneyDecision = selectTargetExecutionDecision(ns, {
      purpose: "money",
      availableRam: allocation.money.ram,
      capabilities,
      currentDecision: previousMoneyDecision,
      minimumTargetImprovementRatio: TARGET_IMPROVEMENT_RATIO,
    });
    const moneyWorkersBeforeDecision = runningMoneyWorkerThreads(ns);
    const moneyDecision: TargetExecutionDecision = moneyWorkersBeforeDecision > 0 && previousMoneyDecision
      ? previousMoneyDecision
      : observedMoneyDecision;
    const observedXpDecision = selectTargetExecutionDecision(ns, {
      purpose: "xp",
      availableRam: allocation.xp.ram,
      capabilities,
      currentDecision: previousXpDecision,
      minimumTargetImprovementRatio: TARGET_IMPROVEMENT_RATIO,
    });
    const xpDecision: TargetExecutionDecision = moneyWorkersBeforeDecision > 0 && previousXpDecision
      ? previousXpDecision
      : observedXpDecision;
    const signature = JSON.stringify({
      moneyTarget: moneyDecision.target,
      moneyMode: moneyDecision.executionMode,
      xpTarget: xpDecision.target,
      xpMode: xpDecision.executionMode,
      moneyRam: bucket(allocation.money.ram),
      xpRam: bucket(allocation.xp.ram),
      hosts: allocation.money.budget.slices.map((slice) => `${slice.host}:${Math.floor(slice.ram)}`),
    });
    const changed = signature !== lastSignature;
    let moneyStatus = "skipped";

    if (changed) {
      stopManagedRuntimeScripts(ns, MANAGED_SCRIPTS);
      lastMoneyExecution = null;
      lastXpExecution = null;
    }

    const moneyRunning = runningMoneyWorkerThreads(ns);
    if (moneyDecision.target && moneyDecision.executionMode && allocation.money.ram > 0 && (changed || moneyRunning === 0)) {
      if (!changed && moneyRunning === 0 && lastMoneyExecution?.mode === "batch") {
        stopManagedRuntimeScripts(ns, ["farm-xp.js"]);
      }
      const result = await runMoneyManager(ns, {
        target: moneyDecision.target,
        ramBudget: allocation.money.budget,
        homeReservedRam: HOME_RESERVED_RAM,
        executionMode: moneyDecision.executionMode === "xp-engine" ? "money-engine" : moneyDecision.executionMode,
        targetCandidates: moneyDecision.candidates,
      });
      moneyStatus = `${result.mode}/${result.status}`;
      lastMoneyExecution = result;
    } else if (moneyRunning > 0) {
      moneyStatus = "already-running";
    }

    const xpRunning = runningThreadsForDecision(ns, xpDecision);
    const xpBudget = mergeRamBudgets(
      allocation.xp.budget,
      lastMoneyExecution?.residualBudget ?? { slices: [] }
    );
    if (xpDecision.target && (xpDecision.executionMode === "xp-engine" || xpDecision.executionMode === "prepare") && allocation.xp.ram > 0 && (changed || xpRunning === 0)) {
      lastXpExecution = await runXpManager(ns, {
        target: xpDecision.target,
        ramBudget: xpBudget,
        homeReservedRam: HOME_RESERVED_RAM,
        executionMode: xpDecision.executionMode,
      });
    }

    const measurement = measureRuntime(ns);
    const diagnosticSignature = createDiagnosticSignature(capabilities, moneyDecision, xpDecision, measurement);
    const now = Date.now();
    if (diagnosticSignature !== lastDiagnosticSignature || now - lastMetricDiagnosticAt >= METRIC_DIAGNOSTIC_INTERVAL_MS) {
      printTacticalDiagnostics(ns, {
        runState,
        policy,
        capabilities,
        moneyDecision,
        xpDecision,
        measurement,
        moneyExecution: lastMoneyExecution,
        xpExecution: lastXpExecution,
        moneyStatus,
      });
      lastDiagnosticSignature = diagnosticSignature;
      lastMetricDiagnosticAt = now;
    }

    lastSignature = signature;
    previousMoneyDecision = moneyDecision;
    previousXpDecision = xpDecision;
    const loopDelay = tacticalLoopDelay(moneyDecision, xpDecision);
    ns.print(`[LOOP] next=${(loopDelay / 1000).toFixed(1)}s`);
    await ns.sleep(loopDelay);
  }
}

function disableNoisyLogs(ns: NS): void {
  for (const functionName of [
    "scan",
    "sleep",
    "getServerMaxMoney",
    "getServerMoneyAvailable",
    "getServerMinSecurityLevel",
    "getServerSecurityLevel",
    "getServerRequiredHackingLevel",
    "getServerMaxRam",
    "getServerUsedRam",
    "getServerNumPortsRequired",
    "getHackingLevel",
  ]) {
    ns.disableLog(functionName);
  }
}

export function createTacticalPolicy(runState?: RunState): RamPolicy {
  if (runState?.phase === RunPhase.BitNodeRush) {
    return {
      moneyRatio: 0.05,
      xpRatio: 0.95,
      shareRatio: 0,
      homeReservedRam: HOME_RESERVED_RAM,
    };
  }

  return {
    moneyRatio: 0.75,
    xpRatio: 0.25,
    shareRatio: 0,
    homeReservedRam: HOME_RESERVED_RAM,
  };
}

function runningThreadsForDecision(ns: NS, decision: TargetExecutionDecision): number {
  if (!decision.target || !decision.executionMode) return 0;
  const scripts = scriptsForMode(decision.executionMode);
  return capabilitiesHosts(ns).reduce((total, host) =>
    total + ns.ps(host)
      .filter((process) =>
        scripts.includes(process.filename) &&
        process.args.some((argument) => String(argument) === decision.target)
      )
      .reduce((threads, process) => threads + process.threads, 0)
  , 0);
}

function runningMoneyWorkerThreads(ns: NS): number {
  const scripts = ["loop.js", "farm.js", "hack-once.js", "grow-once.js", "weaken-once.js"];
  return capabilitiesHosts(ns).reduce((total, host) =>
    total + ns.ps(host)
      .filter((process) => scripts.includes(process.filename))
      .reduce((threads, process) => threads + process.threads, 0)
  , 0);
}

function scriptsForMode(mode: NonNullable<TargetExecutionDecision["executionMode"]>): readonly string[] {
  if (mode === "lightweight-fallback") return ["loop.js"];
  if (mode === "prepare") return ["grow-once.js", "weaken-once.js"];
  if (mode === "money-engine") return ["farm.js"];
  if (mode === "xp-engine") return ["farm-xp.js"];
  return ["hack-once.js", "grow-once.js", "weaken-once.js"];
}

function tacticalLoopDelay(moneyDecision: TargetExecutionDecision, xpDecision: TargetExecutionDecision): number {
  if (moneyDecision.executionMode === "batch") return BATCH_TACTICAL_LOOP_MS;
  if (moneyDecision.executionMode === "prepare" || xpDecision.executionMode === "prepare") return PREPARE_TACTICAL_LOOP_MS;
  return NORMAL_TACTICAL_LOOP_MS;
}

interface RuntimeMeasurement {
  readonly runningRam: number;
  readonly threads: number;
  readonly hosts: number;
  readonly activeHosts: readonly string[];
  readonly activeModes: readonly string[];
  readonly moneyPerSecond: number;
  readonly xpPerSecond: number;
  readonly details: readonly {
    readonly host: string;
    readonly availableRam: number;
    readonly threads: number;
    readonly scripts: readonly string[];
  }[];
}

function measureRuntime(ns: NS): RuntimeMeasurement {
  let runningRam = 0;
  let threads = 0;
  let hosts = 0;
  const activeHosts: string[] = [];
  const activeModes = new Set<string>();
  let moneyPerSecond = 0;
  let xpPerSecond = 0;
  const details: RuntimeMeasurement["details"][number][] = [];
  for (const host of capabilitiesHosts(ns)) {
    const processes = ns.ps(host).filter((process) => MANAGED_SCRIPTS.includes(process.filename));
    if (processes.length > 0) {
      hosts++;
      activeHosts.push(host);
    }
    let hostThreads = 0;
    for (const process of processes) {
      threads += process.threads;
      hostThreads += process.threads;
      runningRam += ns.getScriptRam(process.filename, host) * process.threads;
      activeModes.add(modeForScript(process.filename, process.args));
      const running = ns.getRunningScript(process.pid, host);
      if (running && running.onlineRunningTime > 0) {
        moneyPerSecond += running.onlineMoneyMade / running.onlineRunningTime;
        xpPerSecond += running.onlineExpGained / running.onlineRunningTime;
      }
    }
    details.push(Object.freeze({
      host,
      availableRam: Math.max(0, ns.getServerMaxRam(host) - ns.getServerUsedRam(host) - (host === "home" ? HOME_RESERVED_RAM : 0)),
      threads: hostThreads,
      scripts: Object.freeze(processes.map((process) => `${process.filename}:${process.threads}`).sort()),
    }));
  }
  return Object.freeze({
    runningRam,
    threads,
    hosts,
    activeHosts: Object.freeze(activeHosts),
    activeModes: Object.freeze([...activeModes].sort()),
    moneyPerSecond,
    xpPerSecond,
    details: Object.freeze(details),
  });
}

function capabilitiesHosts(ns: NS): string[] {
  const visited = new Set<string>();
  const queue = ["home"];
  while (queue.length > 0) {
    const host = queue.shift();
    if (!host || visited.has(host)) continue;
    visited.add(host);
    for (const neighbor of ns.scan(host)) {
      if (!visited.has(neighbor)) queue.push(neighbor);
    }
  }
  return [...visited].filter((host) => ns.hasRootAccess(host)).sort((a, b) => a.localeCompare(b));
}

function bucket(value: number): number {
  return Math.floor(value / 64) * 64;
}

function modeForScript(script: string, args: readonly (string | number | boolean)[]): string {
  if (script === "loop.js") return "lightweight-fallback";
  if (script === "farm.js") return "money-engine";
  if (script === "farm-xp.js") return "xp-engine";
  if (script === "hack-once.js") return "batch";
  if ((script === "grow-once.js" || script === "weaken-once.js") && Number(args[1] ?? 0) > 0) return "batch";
  if (script === "grow-once.js" || script === "weaken-once.js") return "prepare";
  return script;
}

function createDiagnosticSignature(
  capabilities: RuntimeCapabilitySet,
  moneyDecision: TargetExecutionDecision,
  xpDecision: TargetExecutionDecision,
  measurement: RuntimeMeasurement
): string {
  return JSON.stringify({
    capabilities: capabilities.capabilities.map((capability) => `${capability.id}:${capability.status}`),
    money: `${moneyDecision.target}:${moneyDecision.executionMode}`,
    xp: `${xpDecision.target}:${xpDecision.executionMode}`,
    hosts: measurement.activeHosts,
    modes: measurement.activeModes,
    threads: measurement.threads,
  });
}

function printTacticalDiagnostics(
  ns: NS,
  input: {
    readonly runState: RunState;
    readonly policy: RamPolicy;
    readonly capabilities: RuntimeCapabilitySet;
    readonly moneyDecision: TargetExecutionDecision;
    readonly xpDecision: TargetExecutionDecision;
    readonly measurement: RuntimeMeasurement;
    readonly moneyExecution: MoneyManagerResult | null;
    readonly xpExecution: XpManagerResult | null;
    readonly moneyStatus: string;
  }
): void {
  const plannedRam = (input.moneyExecution?.plannedRam ?? 0) + (input.xpExecution?.plannedRam ?? 0);
  const plannedThreads = (input.moneyExecution?.plannedThreads ?? 0) + (input.xpExecution?.plannedThreads ?? 0);
  const plannedHosts = new Set([
    ...(input.moneyExecution?.plannedHosts ?? []),
    ...(input.xpExecution?.plannedHosts ?? []),
  ]);
  const blockingReason = input.moneyDecision.executionMode === "lightweight-fallback"
    ? richerCapabilityBlockers(input.capabilities)
    : "none";

  ns.print(`[RECOVERY] slice=${RECOVERY_SLICE} progression=tactical-recovery phase=${input.runState.phase}`);
  ns.print(`[PURPOSE] money=${ns.format.percent(input.policy.moneyRatio)} xp=${ns.format.percent(input.policy.xpRatio)} share=${ns.format.percent(input.policy.shareRatio)}`);
  ns.print(`[CAPABILITIES] ${input.capabilities.capabilities
    .filter((capability) => ["distributed-lightweight-execution", "target-preparation", "normal-money-execution", "normal-xp-execution", "atomic-batch-execution"].includes(capability.id))
    .map((capability) => `${capability.id}=${capability.status}:${capability.measuredRamCost ?? "?"}GB`)
    .join(" ")}`);
  ns.print(`[DECISION] purpose=money target=${input.moneyDecision.target ?? "none"} requested=${input.moneyDecision.executionMode ?? "none"} prepare=${input.moneyDecision.preparationRequired} retained=${input.moneyDecision.retainedCurrentTarget}`);
  ns.print(`[DECISION] purpose=xp target=${input.xpDecision.target ?? "none"} requested=${input.xpDecision.executionMode ?? "none"} retained=${input.xpDecision.retainedCurrentTarget}`);
  ns.print(`[EXECUTION] requested=${input.moneyDecision.executionMode ?? "none"} active=${input.measurement.activeModes.join(",") || "none"} money=${input.moneyStatus}`);
  ns.print(`[RAM] budget=${(input.moneyDecision.availableRam + input.xpDecision.availableRam).toFixed(2)}GB planned=${plannedRam.toFixed(2)}GB actual=${input.measurement.runningRam.toFixed(2)}GB`);
  ns.print(`[MONEY][PORTFOLIO] targets=${input.moneyExecution?.targetAllocations.length ?? 0} budget=${input.moneyDecision.availableRam.toFixed(2)}GB planned=${(input.moneyExecution?.plannedRam ?? 0).toFixed(2)}GB residual=${(input.moneyExecution?.residualRam ?? input.moneyDecision.availableRam).toFixed(2)}GB expected=${(input.moneyExecution?.expectedMoneyPerSecond ?? 0).toFixed(2)}/s`);
  for (const target of input.moneyExecution?.targetAllocations ?? []) {
    ns.print(`[MONEY][TARGET] target=${target.target} groups=${target.batchGroups} ram=${target.plannedRam.toFixed(2)}GB efficiency=${target.expectedMoneyPerGbSecond.toFixed(4)}$/GB/s expected=${target.expectedMoneyPerSecond.toFixed(2)}/s`);
  }
  if (input.moneyExecution?.preparationTarget) {
    ns.print(`[MONEY][PREPARE] target=${input.moneyExecution.preparationTarget} residualAfter=${input.moneyExecution.residualRam.toFixed(2)}GB`);
  }
  ns.print(`[THREADS] planned=${plannedThreads} active=${input.measurement.threads} plannedHosts=${plannedHosts.size} activeHosts=${input.measurement.hosts}`);
  ns.print(`[HOSTS] eligible=${input.capabilities.eligibleHosts.join(",") || "none"} active=${input.measurement.activeHosts.join(",") || "none"}`);
  ns.print(`[THROUGHPUT] money=${input.measurement.moneyPerSecond.toFixed(2)}/s xp=${input.measurement.xpPerSecond.toFixed(4)}/s`);
  ns.print(`[NEXT] ${input.moneyDecision.explanation} blocking=${blockingReason}`);
  for (const exclusion of input.moneyDecision.exclusions.slice(0, 3)) {
    ns.print(`[EXCLUDED] ${exclusion.target}: ${exclusion.reason}`);
  }
  for (const host of input.capabilities.hosts.filter((entry) => !entry.eligible)) {
    ns.print(`[HOST-EXCLUDED] ${host.host}: ${host.reason}`);
  }
  for (const failure of [...(input.moneyExecution?.failedHosts ?? []), ...(input.xpExecution?.failedHosts ?? [])]) {
    ns.print(`[HOST-FAILURE] ${failure.host}: ${failure.reason}`);
  }
}

function richerCapabilityBlockers(capabilities: RuntimeCapabilitySet): string {
  const richer = capabilities.capabilities.filter((capability) =>
    ["target-preparation", "normal-money-execution", "normal-xp-execution", "atomic-batch-execution"].includes(capability.id) &&
    !capability.available
  );
  return richer.length === 0
    ? "allocated role RAM is below the richer engine requirement for every current pair"
    : richer.map((capability) => `${capability.id}:${capability.missingPrerequisites.join("|") || capability.reason}`).join("; ");
}
