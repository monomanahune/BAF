import type { NS } from "@ns";
import { getAllServers, getAvailablePortOpeners } from "../common/network";

export interface RootedServerResult {
  readonly hostname: string;
  readonly maxRam: number;
  readonly freeRam: number;
  readonly requiredPorts: number;
}

export interface RootFailure {
  readonly hostname: string;
  readonly reason: string;
}

export interface RootExpansionResult {
  readonly observedServers: number;
  readonly availablePortOpeners: readonly string[];
  readonly attemptedServers: readonly string[];
  readonly rootedServers: readonly RootedServerResult[];
  readonly skippedServers: readonly string[];
  readonly failures: readonly RootFailure[];
  readonly newRootedHostCount: number;
  readonly newUsableRam: number;
  readonly explanation: string;
}

/** Compatibility entry retained for callers that only need the count. */
export function runRootEngine(ns: NS): number {
  return runRootExpansion(ns).newRootedHostCount;
}

export function runRootExpansion(ns: NS): RootExpansionResult {
  let servers: string[];
  try {
    servers = getAllServers(ns).sort((a, b) => a.localeCompare(b));
  } catch (error) {
    const reason = `Network scan failed: ${message(error)}`;
    return freezeResult(0, [], [], [], [], [{ hostname: "network", reason }]);
  }

  let openers: ReturnType<typeof getAvailablePortOpeners>;
  try {
    openers = getAvailablePortOpeners(ns);
  } catch (error) {
    const reason = `Port-opener observation failed: ${message(error)}`;
    return freezeResult(servers.length, [], [], [], [], [{ hostname: "capabilities", reason }]);
  }
  const attemptedServers: string[] = [];
  const rootedServers: RootedServerResult[] = [];
  const skippedServers: string[] = [];
  const failures: RootFailure[] = [];

  for (const server of servers) {
    if (server === "home" || ns.hasRootAccess(server)) continue;
    const requiredPorts = ns.getServerNumPortsRequired(server);
    if (openers.length < requiredPorts) {
      skippedServers.push(server);
      continue;
    }

    attemptedServers.push(server);
    try {
      for (const opener of openers.slice(0, requiredPorts)) opener.run(server);
      ns.nuke(server);
      if (!ns.hasRootAccess(server)) throw new Error("nuke completed without granting root access");
      const maxRam = ns.getServerMaxRam(server);
      const usedRam = ns.getServerUsedRam(server);
      rootedServers.push(Object.freeze({
        hostname: server,
        maxRam,
        freeRam: Math.max(0, maxRam - usedRam),
        requiredPorts,
      }));
      ns.tprint(`[ROOTED] ${server}`);
    } catch (error) {
      const reason = message(error);
      failures.push(Object.freeze({ hostname: server, reason }));
      ns.tprint(`[ROOT][ERROR] ${server}: ${reason}`);
    }
  }

  return freezeResult(
    servers.length,
    openers.map((opener) => opener.file),
    attemptedServers,
    rootedServers,
    skippedServers,
    failures
  );
}

function freezeResult(
  observedServers: number,
  availablePortOpeners: readonly string[],
  attemptedServers: readonly string[],
  rootedServers: readonly RootedServerResult[],
  skippedServers: readonly string[],
  failures: readonly RootFailure[]
): RootExpansionResult {
  const newUsableRam = rootedServers.reduce((total, server) => total + server.maxRam, 0);
  return Object.freeze({
    observedServers,
    availablePortOpeners: Object.freeze([...availablePortOpeners]),
    attemptedServers: Object.freeze([...attemptedServers]),
    rootedServers: Object.freeze([...rootedServers]),
    skippedServers: Object.freeze([...skippedServers]),
    failures: Object.freeze([...failures]),
    newRootedHostCount: rootedServers.length,
    newUsableRam,
    explanation: `Root expansion rooted ${rootedServers.length} host(s), added ${newUsableRam}GB potential RAM, skipped ${skippedServers.length}, failed ${failures.length}.`,
  });
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
