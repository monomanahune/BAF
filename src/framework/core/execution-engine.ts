import type { NS } from "@ns";
import type { ExecutionRequest } from "./execution-request";
import { getRootedServers } from "../common/network";

export interface ExecutionOptions {
  homeReservedRam: number;
  killRoleScripts?: string[];
}

export interface ExecutionResult {
  requestedThreads: number;
  launchedThreads: number;
  success: boolean;
}

export async function executeRequest(
  ns: NS,
  request: ExecutionRequest,
  options: ExecutionOptions
): Promise<ExecutionResult> {
  const scriptRam = ns.getScriptRam(request.script, "home");

  if (scriptRam <= 0) {
    ns.tprint(`[EXEC][ERROR] Invalid RAM for ${request.script}`);
    return {
      requestedThreads: request.threads,
      launchedThreads: 0,
      success: false,
    };
  }

  if (!ns.fileExists(request.script, "home")) {
    ns.tprint(`[EXEC][ERROR] Missing script ${request.script}`);
    return {
      requestedThreads: request.threads,
      launchedThreads: 0,
      success: false,
    };
  }

  let remaining = request.threads;
  let launched = 0;

  const servers = getRootedServers(ns).sort((a, b) => {
    if (a === "home") return 1;
    if (b === "home") return -1;
    return ns.getServerMaxRam(b) - ns.getServerMaxRam(a);
  });

  for (const server of servers) {
    if (remaining <= 0) break;

    await ns.scp(request.script, server, "home");

    const maxRam = ns.getServerMaxRam(server);
    const usedRam = ns.getServerUsedRam(server);
    const reserved = server === "home" ? options.homeReservedRam : 0;
    const usableRam = Math.max(0, maxRam - usedRam - reserved);

    const possibleThreads = Math.floor(usableRam / scriptRam);
    const threads = Math.min(possibleThreads, remaining);

    if (threads <= 0) continue;

    const pid = ns.exec(request.script, server, threads, ...request.args);

    if (pid === 0) continue;

    remaining -= threads;
    launched += threads;
  }

  return {
    requestedThreads: request.threads,
    launchedThreads: launched,
    success: launched === request.threads,
  };
}

export function stopScriptsEverywhere(ns: NS, scripts: string[]): void {
  for (const server of getRootedServers(ns)) {
    for (const process of ns.ps(server)) {
      if (scripts.includes(process.filename)) {
        ns.kill(process.pid);
      }
    }
  }
}
