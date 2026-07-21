import type { NS } from "@ns";
import { GameContext } from "./framework/context/game-context";
import { observeRuntimeCapabilities } from "./framework/context/runtime-capability";
import {
  selectTargetExecutionDecision,
  type TargetExecutionDecision,
} from "./framework/decision/target-execution-decision";
import { EarlyGameRuntimeCoordinator } from "./framework/early-game/early-game-runtime-coordinator";
import { createDefaultEarlyGameRuntimeConfiguration } from "./framework/early-game/early-game-runtime-model";
import { runInfrastructureManager } from "./framework/managers/infrastructure-manager";
import { runMoneyManager } from "./framework/managers/money-manager";
import { ensureOptionalRuntime } from "./framework/managers/optional-runtime-manager";
import {
  allocateRuntimeRam,
  stopManagedRuntimeScripts,
} from "./framework/managers/runtime-manager";
import { runXpManager } from "./framework/managers/xp-manager";
import { ACCESS_PROGRAMS } from "./framework/progression/access-program";
import type { RamPolicy } from "./framework/scheduler/ram-allocator";
import { determineRunState } from "./framework/state/run-state-machine";
import { RunPhase, type RunState } from "./framework/state/run-state";

const HOME_RESERVED_RAM = 32;
const NORMAL_TACTICAL_LOOP_MS = 60_000;
const BATCH_TACTICAL_LOOP_MS = 5_000;
const MANAGED_SCRIPTS = [
  "loop.js",
  "farm.js",
  "farm-xp.js",
  "share-ram-loop.js",
  "hack-once.js",
  "grow-once.js",
  "weaken-once.js",
  "batch-manager.js",
  "prepare.js",
];

export async function main(ns: NS): Promise<void> {
  disableNoisyLogs(ns);

  const earlyGame = new EarlyGameRuntimeCoordinator(
    ns,
    createDefaultEarlyGameRuntimeConfiguration({ homeReserve: HOME_RESERVED_RAM })
  );
  let lastSignature = "";

  while (true) {
    runInfrastructureManager(ns);

    const earlyResult = await earlyGame.runIfEarlyGame();
    ns.print(
      `[EARLY] status=${earlyResult.status} profile=${earlyResult.profileResolution.selectedProfile?.id ?? "none"} ` +
      `target=${earlyResult.targetResult?.selectedTarget ?? "none"} threads=${earlyResult.deploymentPlan?.totalThreads ?? 0}`
    );
    if (earlyResult.status !== "normal-runtime-reached") {
      await ns.sleep(60_000);
      continue;
    }

    const runState = determineRunState(ns, new GameContext(ns));
    const policy = createTacticalPolicy(ns, runState);
    const launchCapabilities = observeRuntimeCapabilities(ns, {
      homeReservedRam: HOME_RESERVED_RAM,
      reclaimableScripts: MANAGED_SCRIPTS,
    });
    const singularityAvailable = launchCapabilities.capabilities
      .find((capability) => capability.id === "singularity-observation")?.available === true;
    const strategicAvailable = launchCapabilities.capabilities
      .find((capability) => capability.id === "strategic-runtime")?.available === true;
    const progressionRuntime = singularityAvailable
      ? await ensureOptionalRuntime(ns, {
          script: "progression-runtime.js",
          args: ["--live-install"],
          homeReservedRam: HOME_RESERVED_RAM,
          explanation: "Progression runtime launched with explicit live installation authorization.",
        })
      : unavailableOptionalRuntime("progression-runtime.js", "Required Singularity observation is unavailable.");
    const strategicRuntime = strategicAvailable
      ? await ensureOptionalRuntime(ns, {
          script: "strategic-runtime.js",
          args: [],
          homeReservedRam: HOME_RESERVED_RAM,
          explanation: "Optional strategic runtime launched outside the tactical base entry.",
        })
      : unavailableOptionalRuntime("strategic-runtime.js", "Measured strategic runtime is unavailable or unaffordable.");

    const allocation = allocateRuntimeRam(ns, policy, MANAGED_SCRIPTS);
    const capabilities = observeRuntimeCapabilities(ns, {
      homeReservedRam: HOME_RESERVED_RAM,
      reclaimableScripts: MANAGED_SCRIPTS,
    });
    const moneyDecision = selectTargetExecutionDecision(ns, {
      purpose: "money",
      availableRam: allocation.money.ram,
      capabilities,
    });
    const xpDecision = selectTargetExecutionDecision(ns, {
      purpose: "xp",
      availableRam: allocation.xp.ram,
      capabilities,
    });
    const signature = JSON.stringify({
      moneyTarget: moneyDecision.target,
      moneyMode: moneyDecision.executionMode,
      xpTarget: xpDecision.target,
      xpMode: xpDecision.executionMode,
      moneyRam: bucket(allocation.money.ram),
      xpRam: bucket(allocation.xp.ram),
    });
    const changed = signature !== lastSignature;
    let moneyStatus = "skipped";
    let moneyLaunchedRam = 0;
    let moneyLaunchedThreads = 0;
    let xpLaunchedThreads = 0;

    if (changed) {
      stopManagedRuntimeScripts(ns, MANAGED_SCRIPTS);
    }

    const moneyRunning = runningThreadsForDecision(ns, moneyDecision);
    if (moneyDecision.target && moneyDecision.executionMode && allocation.money.ram > 0 && (changed || moneyRunning === 0)) {
      const result = await runMoneyManager(ns, {
        target: moneyDecision.target,
        ramBudget: allocation.money.budget,
        homeReservedRam: HOME_RESERVED_RAM,
        executionMode: moneyDecision.executionMode === "xp-engine" ? "money-engine" : moneyDecision.executionMode,
      });
      moneyStatus = `${result.mode}/${result.status}`;
      moneyLaunchedRam = result.launchedRam;
      moneyLaunchedThreads = result.launchedThreads;
    } else if (moneyRunning > 0) {
      moneyStatus = "already-running";
      moneyLaunchedThreads = moneyRunning;
    }

    const xpRunning = runningThreadsForDecision(ns, xpDecision);
    if (xpDecision.target && xpDecision.executionMode === "xp-engine" && allocation.xp.ram > 0 && (changed || xpRunning === 0)) {
      xpLaunchedThreads = await runXpManager(ns, {
        target: xpDecision.target,
        ramBudget: allocation.xp.budget,
        homeReservedRam: HOME_RESERVED_RAM,
      });
    } else if (xpRunning > 0) {
      xpLaunchedThreads = xpRunning;
    }

    const measurement = measureRuntime(ns);
    ns.print(`[PHASE] ${runState.phase}`);
    ns.print(
      `[POLICY] money=${ns.format.percent(policy.moneyRatio)} ` +
      `xp=${ns.format.percent(policy.xpRatio)} share=${ns.format.percent(policy.shareRatio)}`
    );
    ns.print(
      `[TACTICAL] purpose=money target=${moneyDecision.target ?? "none"} ` +
      `mode=${moneyDecision.executionMode ?? "none"} prepare=${moneyDecision.preparationRequired}`
    );
    ns.print(
      `[RAM] allocated=${(allocation.money.ram + allocation.xp.ram).toFixed(1)} ` +
      `planned=${(moneyDecision.ramRequirement + xpDecision.ramRequirement).toFixed(1)} ` +
      `running=${measurement.runningRam.toFixed(1)} hosts=${measurement.hosts} threads=${measurement.threads}`
    );
    ns.print(
      `[EXECUTION] money=${moneyStatus} launchedRam=${moneyLaunchedRam.toFixed(1)} ` +
      `moneyThreads=${moneyLaunchedThreads} xpThreads=${xpLaunchedThreads}`
    );
    ns.print(
      `[CAPABILITY] progression=${progressionRuntime.status}:${progressionRuntime.ramCost.toFixed(1)}GB ` +
      `strategic=${strategicRuntime.status}:${strategicRuntime.ramCost.toFixed(1)}GB`
    );
    ns.print(
      `[NEXT] ${moneyDecision.explanation} ` +
      `${moneyDecision.exclusions[0]?.reason ?? ""}`
    );

    lastSignature = signature;
    const loopDelay = tacticalLoopDelay(moneyDecision);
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
    "getHackingLevel",
  ]) {
    ns.disableLog(functionName);
  }
}

export function createTacticalPolicy(ns: NS, runState?: RunState): RamPolicy {
  if (runState?.phase === RunPhase.BitNodeRush) {
    return {
      moneyRatio: 0.05,
      xpRatio: 0.95,
      shareRatio: 0,
      homeReservedRam: HOME_RESERVED_RAM,
    };
  }

  const missingPrograms = ACCESS_PROGRAMS.some((program) => !ns.fileExists(program, "home"));

  return {
    moneyRatio: missingPrograms ? 0.85 : 0.75,
    xpRatio: missingPrograms ? 0.15 : 0.25,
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

function scriptsForMode(mode: NonNullable<TargetExecutionDecision["executionMode"]>): readonly string[] {
  if (mode === "lightweight-fallback") return ["loop.js"];
  if (mode === "prepare") return ["grow-once.js", "weaken-once.js"];
  if (mode === "money-engine") return ["farm.js"];
  if (mode === "xp-engine") return ["farm-xp.js"];
  return ["hack-once.js", "grow-once.js", "weaken-once.js"];
}

function tacticalLoopDelay(moneyDecision: TargetExecutionDecision): number {
  return moneyDecision.executionMode === "batch"
    ? BATCH_TACTICAL_LOOP_MS
    : NORMAL_TACTICAL_LOOP_MS;
}

function measureRuntime(ns: NS): { runningRam: number; threads: number; hosts: number } {
  let runningRam = 0;
  let threads = 0;
  let hosts = 0;
  for (const host of capabilitiesHosts(ns)) {
    const processes = ns.ps(host).filter((process) => MANAGED_SCRIPTS.includes(process.filename));
    if (processes.length === 0) continue;
    hosts++;
    for (const process of processes) {
      threads += process.threads;
      runningRam += ns.getScriptRam(process.filename, host) * process.threads;
    }
  }
  return { runningRam, threads, hosts };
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

function unavailableOptionalRuntime(script: string, explanation: string) {
  return Object.freeze({
    script,
    status: "unavailable" as const,
    ramCost: 0,
    host: null,
    explanation,
  });
}
