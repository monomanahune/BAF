import type { NS } from "@ns";
import type { ExecutionRequest } from "./execution-request";
import type { RamBudget } from "../scheduler/ram-allocator";
import { getRootedServers } from "../common/network";

export interface ExecutionOptions {
  homeReservedRam: number;
  ramBudget?: RamBudget;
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

  if (options.ramBudget) {
    for (const slice of options.ramBudget.slices) {
      if (remaining <= 0) break;

      const server = slice.host;
      await ns.scp(request.script, server, "home");

      const usableRam = Math.min(
        Math.max(0, slice.ram),
        getUsableRam(ns, server, options.homeReservedRam)
      );
      const possibleThreads = Math.floor(usableRam / scriptRam);
      const threads = Math.min(possibleThreads, remaining);

      if (threads <= 0) continue;

      const pid = ns.exec(request.script, server, threads, ...request.args);

      if (pid === 0) continue;

      const consumedRam = threads * scriptRam;
      slice.ram = Math.max(0, slice.ram - consumedRam);
      remaining -= threads;
      launched += threads;
    }
  } else {
    const servers = getRootedServers(ns).sort((a, b) => {
      if (a === "home") return 1;
      if (b === "home") return -1;
      return ns.getServerMaxRam(b) - ns.getServerMaxRam(a);
    });

    for (const server of servers) {
      if (remaining <= 0) break;

      await ns.scp(request.script, server, "home");

      const usableRam = getUsableRam(ns, server, options.homeReservedRam);
      const possibleThreads = Math.floor(usableRam / scriptRam);
      const threads = Math.min(possibleThreads, remaining);

      if (threads <= 0) continue;

      const pid = ns.exec(request.script, server, threads, ...request.args);

      if (pid === 0) continue;

      remaining -= threads;
      launched += threads;
    }
  }

  return {
    requestedThreads: request.threads,
    launchedThreads: launched,
    success: launched === request.threads,
  };
}

function getUsableRam(ns: NS, server: string, homeReservedRam: number): number {
  const maxRam = ns.getServerMaxRam(server);
  const usedRam = ns.getServerUsedRam(server);
  const reserved = server === "home" ? homeReservedRam : 0;

  return Math.max(0, maxRam - usedRam - reserved);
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
