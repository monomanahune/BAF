import type { NS } from "@ns";
import { EarlyGameRuntimeCoordinator } from "../early-game/early-game-runtime-coordinator";
import type { EarlyGameObservationSource } from "../early-game/early-game-runtime-coordinator";
import {
  createDefaultEarlyGameRuntimeConfiguration,
  type EarlyGameCapabilityObservation,
} from "../early-game/early-game-runtime-model";
import { EarlyGameCapabilityObserver } from "../early-game/early-game-capability-observer";

export async function main(ns: NS): Promise<void> {
  const args = parseArgs(ns);
  const configuration = createDefaultEarlyGameRuntimeConfiguration({
    dryRun: !args.execute,
  });
  const observer = args.scenario === "real"
    ? new EarlyGameCapabilityObserver(ns)
    : syntheticObserver(args.scenario, configuration.homeReserve);
  const coordinator = new EarlyGameRuntimeCoordinator(
    ns,
    configuration,
    observer
  );
  const result = await coordinator.runIfEarlyGame({ dryRun: !args.execute });

  ns.tprint(`[EARLY][TOOL] scenario=${args.scenario} execute=${args.execute ? "yes" : "no"}`);
  ns.tprint(`[EARLY][RESULT] status=${result.status} profile=${result.profileResolution.selectedProfile?.id ?? "none"} rooted=${result.rootedCount}`);
  ns.tprint(`[EARLY][OBS] home=${result.observation.homeMaxRam}GB used=${result.observation.homeUsedRam}GB free=${result.observation.homeFreeRam}GB reserve=${result.observation.homeReserve}GB`);
  ns.tprint(`[EARLY][OBS] discovered=${result.observation.discoveredServers.length} rooted=${result.observation.rootedServers.length} rootable=${result.observation.rootableServers.length} externalRam=${result.observation.externalRootedRam}GB externalFree=${result.observation.externalFreeRam}GB`);
  ns.tprint(`[EARLY][OBS] programs=${result.observation.availablePortPrograms.join(",") || "none"} hacking=${result.observation.hackingLevel} currentTarget=${result.observation.currentTarget ?? "none"}`);

  for (const candidate of result.profileResolution.candidates) {
    ns.tprint(`[EARLY][PROFILE] ${candidate.profile.id} order=${candidate.profile.order} satisfied=${candidate.satisfied} blockers=${candidate.blockers.join("; ") || "none"}`);
  }

  if (result.targetResult) {
    ns.tprint(`[EARLY][TARGET] mode=${result.targetResult.mode} selected=${result.targetResult.selectedTarget ?? "none"} best=${result.targetResult.bestTarget ?? "none"} kept=${result.targetResult.keptCurrentTarget} improvement=${result.targetResult.improvementRatio ?? "none"}`);
    for (const candidate of result.targetResult.candidates.slice(0, 8)) {
      ns.tprint(`[EARLY][TARGET][CANDIDATE] ${candidate.server} metric=${candidate.selectedMetric} money=${candidate.moneyScore} xp=${candidate.xpScore} balanced=${candidate.balancedScore}`);
    }
  }

  if (result.deploymentPlan) {
    ns.tprint(`[EARLY][PLAN] id=${result.deploymentPlan.id} fingerprint=${result.deploymentPlan.fingerprint} worker=${result.deploymentPlan.workerScript ?? "none"} target=${result.deploymentPlan.target ?? "none"} threads=${result.deploymentPlan.totalThreads}`);
    for (const host of result.deploymentPlan.eligibleHosts) {
      ns.tprint(`[EARLY][PLAN][HOST] ${host.host} available=${host.availableRam}GB threads=${host.threads} reserve=${host.reserve}`);
    }
    for (const skipped of result.deploymentPlan.skippedHosts) {
      ns.tprint(`[EARLY][PLAN][SKIP] ${skipped.host} | ${skipped.reason}`);
    }
    ns.tprint(`[EARLY][PLAN][ACTIONS] keep=${result.deploymentPlan.processesKept.length} stop=${result.deploymentPlan.processesToStop.length} deploy=${result.deploymentPlan.deploymentsRequired.length} launch=${result.deploymentPlan.launchesRequired.length}`);
  }

  if (result.executionResult) {
    ns.tprint(`[EARLY][EXEC] dryRun=${result.executionResult.dryRun} stopped=${result.executionResult.stopped} deployed=${result.executionResult.deployed} launched=${result.executionResult.launched} failed=${result.executionResult.failed}`);
    for (const message of result.executionResult.messages) {
      ns.tprint(`[EARLY][EXEC][MESSAGE] ${message}`);
    }
  }

  for (const error of result.errors) ns.tprint(`[EARLY][ERROR] ${error}`);
  ns.tprint("[EARLY][TOOL] default is dry-run; pass --execute for real early-game worker mutations.");
}

function parseArgs(ns: NS): { readonly scenario: string; readonly execute: boolean } {
  const args = ns.args.map((arg) => String(arg));
  return {
    scenario: getStringFlag(args, "--scenario") ?? "real",
    execute: args.includes("--execute"),
  };
}

function syntheticObserver(
  scenario: string,
  homeReserve: number
): EarlyGameObservationSource {
  return {
    observe: () => syntheticObservation(scenario, homeReserve),
  };
}

function syntheticObservation(
  scenario: string,
  homeReserve: number
): EarlyGameCapabilityObservation {
  const homeRam = scenario === "8gb-home" ? 8 : scenario === "16gb-home" ? 16 : scenario === "normal-runtime" ? 256 : 32;
  const externalHosts = scenario === "no-external"
    ? []
    : scenario === "multi-rooted" || scenario === "normal-runtime"
      ? ["foodnstuff", "sigma-cosmetics", "joesguns"]
      : ["n00dles"];
  const servers = [
    server("home", homeRam, 1, true, true, 0),
    ...externalHosts.map((host, index) => server(host, index === 0 ? 8 : 16, 0, true, true, 1)),
    server("nectar-net", 16, 0, false, scenario === "new-openers", 1),
  ].sort((a, b) => a.hostname.localeCompare(b.hostname));
  const rooted = servers.filter((server) => server.rooted).map((server) => server.hostname).sort();

  return Object.freeze({
    id: `synthetic-early-game:${scenario}`,
    observedAt: 1_000,
    homeMaxRam: homeRam,
    homeUsedRam: 1,
    homeFreeRam: Math.max(0, homeRam - 1),
    homeReserve,
    discoveredServers: Object.freeze(servers.map((server) => server.hostname).sort()),
    servers: Object.freeze(servers),
    rootedServers: Object.freeze(rooted),
    rootableServers: Object.freeze(servers.filter((server) => server.rootable).map((server) => server.hostname).sort()),
    totalRootedRam: servers.filter((server) => server.rooted).reduce((sum, server) => sum + server.maxRam, 0),
    rootedFreeRam: servers.filter((server) => server.rooted).reduce((sum, server) => sum + server.freeRam, 0),
    externalRootedRam: servers.filter((server) => server.rooted && server.hostname !== "home").reduce((sum, server) => sum + server.maxRam, 0),
    externalFreeRam: servers.filter((server) => server.rooted && server.hostname !== "home").reduce((sum, server) => sum + server.freeRam, 0),
    availablePortPrograms: Object.freeze(scenario === "new-openers" ? ["BruteSSH.exe"] : []),
    hackingLevel: scenario === "normal-runtime" ? 250 : 10,
    hackableServers: Object.freeze(servers.filter((server) => server.hackable).map((server) => server.hostname).sort()),
    managedProcesses: Object.freeze([]),
    deployedScripts: Object.freeze([]),
    currentTarget: null,
    scriptRam: Object.freeze([
      { script: "farm-xp.js", ram: 1.75, available: true },
      { script: "loop.js", ram: 5.25, available: true },
      { script: "autopilot-v2.js", ram: 45, available: true },
      { script: "share-ram-loop.js", ram: 2.6, available: true },
      { script: "hack-once.js", ram: 1.7, available: true },
      { script: "grow-once.js", ram: 1.75, available: true },
      { script: "weaken-once.js", ram: 1.75, available: true },
    ]),
    normalRuntimeAvailable: true,
    warnings: Object.freeze(["Synthetic observation; no mutation should be executed."]),
    errors: Object.freeze([]),
  });
}

function server(
  hostname: string,
  maxRam: number,
  usedRam: number,
  rooted: boolean,
  hackable: boolean,
  requiredPorts: number
) {
  return Object.freeze({
    hostname,
    maxRam,
    usedRam,
    freeRam: Math.max(0, maxRam - usedRam),
    rooted,
    rootable: hostname !== "home" && !rooted && requiredPorts <= 1,
    requiredPorts,
    requiredHackingLevel: 1,
    maxMoney: hostname === "home" ? 0 : 100_000,
    hackable: hostname !== "home" && rooted && hackable,
    workerScriptsPresent: Object.freeze([]),
  });
}

function getStringFlag(args: string[], name: string): string | null {
  const prefix = `${name}=`;
  const value = args.find((arg) => arg.startsWith(prefix));
  return value ? value.slice(prefix.length) : null;
}
