import type { NS } from "@ns";
import { getRootedServers, getAllServers, getAvailablePortOpeners } from "../framework/common/network";
import { findBestTarget } from "../framework/common/targeting";

export interface DeployOptions {
  homeReservedRam?: number;
}

export async function deployAll(ns: NS, script: string, target: string, killExisting: boolean, options: DeployOptions) : Promise<void>  {
  
    target = target ?? findBestTarget(ns) ?? "n00dles";
    script = script ?? "loop.js";

    const rootedServers = getRootedServers(ns);

  for (const server of rootedServers) {
    try {
      if (!ns.fileExists(script, "home")) {
        ns.tprint(`[ERROR] Script ${script} non trouvé sur home.`);
        continue;
      }

      if (!ns.hasRootAccess(server)) {
        ns.tprint(`[SKIP] Le serveur ${server} n'est pas rooté.`);
        continue;
      }

      await ns.scp(script, server, "home");

      if (killExisting) {
        if (server === "home") {
          ns.kill(script, server);
        } else {
          ns.killall(server);
        }
      }

      const freeRam = ns.getServerMaxRam(server) - ns.getServerUsedRam(server);
      const scriptRam = ns.getScriptRam(script, server);
     
      const reservedRam = server === "home" ? options.homeReservedRam ?? 8 : 0;
      const usableRam = Math.max(0, freeRam - reservedRam);
      const threads = Math.floor(usableRam / scriptRam);

      if (threads <= 0 || scriptRam <= 0) {
        ns.tprint(`[SKIP] Pas assez de RAM sur ${server} pour exécuter ${script}`);
        continue;
      }

      const pid = ns.exec(script, server, threads, target);

      if (pid === 0) {
        ns.tprint(`[ERROR] Impossible de lancer ${script} sur ${server}`);
        continue;
      }

      ns.tprint(`[DEPLOY] ${server} -> ${target} x${threads}`);
    } catch (err) {
      ns.tprint(`[ERROR] Échec du déploiement sur ${server}: ${String(err)}`);
    }
  }
}

export function rootAll(ns: NS) : number {

    const servers = getAllServers(ns);
    const openers = getAvailablePortOpeners(ns);

    //const rootedServers = servers.filter((server) => server !== "home" && ns.hasRootAccess(server));
    const unrootedServers = servers.filter((server) => server !== "home" && !ns.hasRootAccess(server));

    let rootedCount = 0;

    for (const server of unrootedServers) {
      const requiredPorts = ns.getServerNumPortsRequired(server);

      if (openers.length < requiredPorts) {
          ns.tprint(`[SKIP] ${server} nécessite ${requiredPorts} ports (disponibles: ${openers.length})`);
          continue;
      }

      for (const opener of openers.slice(0, requiredPorts)) {
          opener.run(server);
      }

      ns.nuke(server);
      rootedCount++;
      ns.tprint(`[ROOTED] ${server}`);
    }

    return rootedCount;

    // for (const server of rootedServers) {
    //     if (ns.getServerSecurityLevel(server) > ns.getServerMinSecurityLevel(server) + 5) {
    //         await ns.weaken(server);
    //     }
    // }
}

export interface FarmDeployOptions extends DeployOptions {
  hackRatio?: number;
  growRatio?: number;
  weakenRatio?: number;
}

export async function deployFarm(
  ns: NS,
  target: string,
  killExisting: boolean,
  options: FarmDeployOptions
): Promise<void> {
  const script = "farm.js";

  const hackRatio = options.hackRatio ?? 0.45;
  const growRatio = options.growRatio ?? 0.35;
  const weakenRatio = options.weakenRatio ?? 0.20;

  const rootedServers = getRootedServers(ns);

  for (const server of rootedServers) {
    try {
      if (!ns.fileExists(script, "home")) {
        ns.tprint(`[ERROR] Script ${script} non trouvé sur home.`);
        continue;
      }

      await ns.scp(script, server, "home");

      if (killExisting) {
        ns.killall(server);
      }

      const freeRam = ns.getServerMaxRam(server) - ns.getServerUsedRam(server);
      const scriptRam = ns.getScriptRam(script, server);

      const reservedRam = server === "home" ? options.homeReservedRam ?? 8 : 0;
      const usableRam = Math.max(0, freeRam - reservedRam);

      const totalThreads = Math.floor(usableRam / scriptRam);

      if (totalThreads <= 0 || scriptRam <= 0) {
        continue;
      }

      const hackThreads = Math.floor(totalThreads * hackRatio);
      const growThreads = Math.floor(totalThreads * growRatio);
      const weakenThreads = Math.max(
        0,
        totalThreads - hackThreads - growThreads
      );

      if (hackThreads > 0) {
        ns.exec(script, server, hackThreads, "hack", target);
      }

      if (growThreads > 0) {
        ns.exec(script, server, growThreads, "grow", target);
      }

      if (weakenThreads > 0) {
        ns.exec(script, server, weakenThreads, "weaken", target);
      }

      ns.tprint(
        `[FARM] ${server} -> ${target} H=${hackThreads} G=${growThreads} W=${weakenThreads}`
      );
    } catch (err) {
      ns.tprint(`[ERROR] Échec deployFarm sur ${server}: ${String(err)}`);
    }
  }
}

export function isTargetPrepared(
  ns: NS,
  target: string,
  moneyThreshold = 0.95,
  securityThreshold = 2
): boolean {
  const money = ns.getServerMoneyAvailable(target);
  const maxMoney = ns.getServerMaxMoney(target);

  const security = ns.getServerSecurityLevel(target);
  const minSecurity = ns.getServerMinSecurityLevel(target);

  const moneyRatio = money / Math.max(maxMoney, 1);
  const securityDelta = security - minSecurity;

  return moneyRatio >= moneyThreshold && securityDelta <= securityThreshold;
}


export interface DistributedExecOptions extends DeployOptions {
  excludeHome?: boolean;
}

export async function execDistributed(
  ns: NS,
  script: string,
  totalThreads: number,
  args: (string | number | boolean)[],
  options: DistributedExecOptions = {}
): Promise<boolean> {
  let remainingThreads = totalThreads;

  const rootedServers = getRootedServers(ns).sort((a, b) => {
    if (a === "home") return 1;
    if (b === "home") return -1;
    return 0;
  });
  const scriptRam = ns.getScriptRam(script, "home");

  if (scriptRam <= 0) {
    ns.tprint(`[ERROR] Invalid RAM for script ${script}`);
    return false;
  }

  for (const server of rootedServers) {
    if (remainingThreads <= 0) {
      break;
    }

    if (options.excludeHome && server === "home") {
      continue;
    }

    if (!ns.fileExists(script, "home")) {
      ns.tprint(`[ERROR] Script ${script} not found on home`);
      return false;
    }

    await ns.scp(script, server, "home");

    const maxRam = ns.getServerMaxRam(server);
    const usedRam = ns.getServerUsedRam(server);
    const freeRam = maxRam - usedRam;

    const reservedRam = server === "home" ? options.homeReservedRam ?? 8 : 0;
    const usableRam = Math.max(0, freeRam - reservedRam);

    const availableThreads = Math.floor(usableRam / scriptRam);
    const threadsToRun = Math.min(availableThreads, remainingThreads);

    if (threadsToRun <= 0) {
      continue;
    }

    const pid = ns.exec(script, server, threadsToRun, ...args);

    if (pid === 0) {
      ns.print(`[WARN] Failed to exec ${script} on ${server}`);
      continue;
    }

    remainingThreads -= threadsToRun;

    ns.print(
      `[EXEC] ${script} x${threadsToRun} on ${server}, remaining=${remainingThreads}`
    );
  }

  if (remainingThreads > 0) {
    ns.tprint(
      `[WARN] Could not allocate all threads for ${script}. Missing ${remainingThreads}/${totalThreads}`
    );
    return false;
  }

  return true;
}
