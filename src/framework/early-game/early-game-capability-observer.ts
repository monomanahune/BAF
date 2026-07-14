import type { NS } from "@ns";
import { getAllServers, getAvailablePortOpeners } from "../common/network";
import type {
  EarlyGameCapabilityObservation,
  EarlyGameManagedProcess,
  EarlyGameScriptRamCost,
  EarlyGameServerObservation,
} from "./early-game-runtime-model";

export interface EarlyGameCapabilityObserverOptions {
  readonly homeReserve: number;
  readonly managedMarker: string;
  readonly workerScripts: readonly string[];
  readonly normalRuntimeScripts: readonly string[];
  readonly observedAt?: number;
}

export class EarlyGameCapabilityObserver {
  constructor(private readonly ns: NS) {}

  observe(options: EarlyGameCapabilityObserverOptions): EarlyGameCapabilityObservation {
    const observedAt = options.observedAt ?? Date.now();
    const discoveredServers = getAllServers(this.ns).sort((a, b) => a.localeCompare(b));
    const openers = getAvailablePortOpeners(this.ns).map((opener) => opener.file).sort((a, b) => a.localeCompare(b));
    const servers = discoveredServers.map((hostname) => observeServer(this.ns, hostname, openers.length, options.workerScripts));
    const rootedServers = servers.filter((server) => server.rooted).map((server) => server.hostname).sort((a, b) => a.localeCompare(b));
    const rootableServers = servers.filter((server) => server.rootable).map((server) => server.hostname).sort((a, b) => a.localeCompare(b));
    const managedProcesses = collectManagedProcesses(this.ns, rootedServers, options.managedMarker);
    const scriptRam = collectScriptRam(this.ns, [...new Set([...options.workerScripts, ...options.normalRuntimeScripts])].sort());
    const currentTarget = managedProcesses[0]?.target ?? null;
    const homeMaxRam = this.ns.getServerMaxRam("home");
    const homeUsedRam = this.ns.getServerUsedRam("home");
    const homeFreeRam = Math.max(0, homeMaxRam - homeUsedRam);

    return Object.freeze({
      id: `early-game-observation:${observedAt}:${hashString(discoveredServers.join("|"))}`,
      observedAt,
      homeMaxRam,
      homeUsedRam,
      homeFreeRam,
      homeReserve: options.homeReserve,
      discoveredServers: Object.freeze(discoveredServers),
      servers: Object.freeze(servers),
      rootedServers: Object.freeze(rootedServers),
      rootableServers: Object.freeze(rootableServers),
      totalRootedRam: sum(servers.filter((server) => server.rooted), (server) => server.maxRam),
      rootedFreeRam: sum(servers.filter((server) => server.rooted), (server) => server.freeRam),
      externalRootedRam: sum(servers.filter((server) => server.rooted && server.hostname !== "home"), (server) => server.maxRam),
      externalFreeRam: sum(servers.filter((server) => server.rooted && server.hostname !== "home"), (server) => server.freeRam),
      availablePortPrograms: Object.freeze(openers),
      hackingLevel: this.ns.getHackingLevel(),
      hackableServers: Object.freeze(servers.filter((server) => server.hackable).map((server) => server.hostname).sort((a, b) => a.localeCompare(b))),
      managedProcesses: Object.freeze(managedProcesses),
      deployedScripts: Object.freeze(collectDeployedScripts(this.ns, rootedServers, options.workerScripts)),
      currentTarget,
      scriptRam: Object.freeze(scriptRam),
      normalRuntimeAvailable: options.normalRuntimeScripts.every((script) =>
        this.ns.fileExists(script, "home") && this.ns.getScriptRam(script, "home") > 0
      ),
      warnings: Object.freeze([]),
      errors: Object.freeze([]),
    });
  }
}

function observeServer(
  ns: NS,
  hostname: string,
  openerCount: number,
  workerScripts: readonly string[]
): EarlyGameServerObservation {
  const requiredPorts = ns.getServerNumPortsRequired(hostname);
  const requiredHackingLevel = ns.getServerRequiredHackingLevel(hostname);
  const maxMoney = ns.getServerMaxMoney(hostname);
  const rooted = ns.hasRootAccess(hostname);

  return Object.freeze({
    hostname,
    maxRam: ns.getServerMaxRam(hostname),
    usedRam: ns.getServerUsedRam(hostname),
    freeRam: Math.max(0, ns.getServerMaxRam(hostname) - ns.getServerUsedRam(hostname)),
    rooted,
    rootable: hostname !== "home" && !rooted && requiredPorts <= openerCount,
    requiredPorts,
    requiredHackingLevel,
    maxMoney,
    hackable: hostname !== "home" &&
      rooted &&
      maxMoney > 0 &&
      requiredHackingLevel <= ns.getHackingLevel(),
    workerScriptsPresent: Object.freeze(workerScripts.filter((script) => ns.fileExists(script, hostname)).sort()),
  });
}

function collectManagedProcesses(
  ns: NS,
  rootedServers: readonly string[],
  marker: string
): EarlyGameManagedProcess[] {
  return rootedServers
    .flatMap((host) => ns.ps(host).filter((process) =>
      process.args.some((argument) => String(argument) === marker)
    ).map((process) => Object.freeze({
      host,
      pid: process.pid,
      filename: process.filename,
      threads: process.threads,
      args: Object.freeze([...process.args] as (string | number | boolean)[]),
      target: process.args.length > 0 ? String(process.args[0]) : null,
      marker,
    })))
    .sort((a, b) => a.host.localeCompare(b.host) || a.pid - b.pid);
}

function collectScriptRam(ns: NS, scripts: readonly string[]): EarlyGameScriptRamCost[] {
  return scripts.map((script) => {
    const ram = ns.getScriptRam(script, "home");
    return Object.freeze({
      script,
      ram,
      available: ns.fileExists(script, "home") && ram > 0,
    });
  });
}

function collectDeployedScripts(
  ns: NS,
  hosts: readonly string[],
  scripts: readonly string[]
): { readonly host: string; readonly script: string }[] {
  return hosts.flatMap((host) =>
    scripts
      .filter((script) => ns.fileExists(script, host))
      .map((script) => Object.freeze({ host, script }))
  ).sort((a, b) => a.host.localeCompare(b.host) || a.script.localeCompare(b.script));
}

function sum<T>(items: readonly T[], selector: (item: T) => number): number {
  return items.reduce((total, item) => total + selector(item), 0);
}

function hashString(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
