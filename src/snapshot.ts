import type { NS } from "@ns";

interface ServerSnapshot {
  name: string;
  neighbors: string[];
  rooted: boolean;
  backdoorInstalled: boolean;
  requiredHackingLevel: number;
  requiredPorts: number;
  maxMoney: number;
  currentMoney: number;
  moneyRatio: number;
  minSecurity: number;
  currentSecurity: number;
  securityDelta: number;
  maxRam: number;
  usedRam: number;
  freeRam: number;
  cores: number;
  hackable: boolean;
}

interface FactionBackdoorTarget {
  faction: string;
  server: string;
}

export async function main(ns: NS): Promise<void> {
  const servers = discoverServers(ns);

  const snapshot = {
    generatedAt: new Date().toISOString(),

    reset: getResetInfoSafe(ns),

    player: getPlayerInfo(ns),

    home: getHomeInfo(ns),

    programs: getOwnedPrograms(ns),

    augmentations: {
      available: false,
      reason: "Not captured in low-RAM snapshot. Singularity API requires Source-File 4.",
      note: "Track augmentations manually in memory.json until SF4 is available.",
    },

    sourceFiles: {
      available: false,
      reason: "Not captured in low-RAM snapshot. Owned Source Files require high-RAM/Singularity access.",
      note: "Track completed BitNodes manually in memory.json if needed.",
    },

    factions: getKnownFactionStatus(ns),

    cloudServers: getCloudServerInfo(ns),

    servers,

    knownServerNames: servers.map((server) => server.name),

    summary: getSummary(ns, servers),
  };

  await ns.write("/data/snapshot.json", JSON.stringify(snapshot, null, 2), "w");

  ns.tprint(JSON.stringify(snapshot));
  ns.tprint(`Snapshot écrit dans /data/snapshot.json (${servers.length} serveurs).`);
}

function discoverServers(ns: NS): ServerSnapshot[] {
  const visited = new Set<string>();
  const queue: string[] = ["home"];
  const servers: ServerSnapshot[] = [];

  while (queue.length > 0) {
    const server = queue.shift();
    if (!server) continue;

    if (visited.has(server)) continue;
    visited.add(server);

    for (const neighbor of ns.scan(server)) {
      if (!visited.has(neighbor)) {
        queue.push(neighbor);
      }
    }

    servers.push(getServerInfo(ns, server));
  }

  return servers;
}

function getResetInfoSafe(ns: NS): Record<string, unknown> {
  try {
    return {
      available: true,
      info: ns.getResetInfo(),
    };
  } catch (e) {
    return {
      available: false,
      reason: String(e),
    };
  }
}

function getPlayerInfo(ns: NS): Record<string, unknown> {
  const player = ns.getPlayer() as any;

  return {
    hackingLevel: ns.getHackingLevel(),
    money: ns.getServerMoneyAvailable("home"),

    city: player.city,
    location: player.location,

    karma: ns.heart.break(),

    skills: player.skills,
    exp: player.exp,

    factions: player.factions,
    jobs: player.jobs,

    tor: ns.hasTorRouter(),

    playtimeSinceLastAug: player.playtimeSinceLastAug,
    playtimeSinceLastBitnode: player.playtimeSinceLastBitnode,
  };
}

function getHomeInfo(ns: NS): Record<string, number> {
  const home = ns.getServer("home");
  const maxRam = ns.getServerMaxRam("home");
  const usedRam = ns.getServerUsedRam("home");

  return {
    maxRam,
    usedRam,
    freeRam: maxRam - usedRam,
    cores: home.cpuCores,
  };
}

function getOwnedPrograms(ns: NS): string[] {
  const programs = [
    "BruteSSH.exe",
    "FTPCrack.exe",
    "relaySMTP.exe",
    "HTTPWorm.exe",
    "SQLInject.exe",
    "ServerProfiler.exe",
    "DeepscanV1.exe",
    "DeepscanV2.exe",
    "AutoLink.exe",
    "Formulas.exe",
  ];

  return programs.filter((program) => ns.fileExists(program, "home"));
}

function getKnownFactionStatus(ns: NS): Record<string, Record<string, unknown>> {
  return {
    CyberSec: factionServer(ns, "CSEC"),
    NiteSec: factionServer(ns, "avmnite-02h"),
    "The Black Hand": factionServer(ns, "I.I.I.I"),
    BitRunners: factionServer(ns, "run4theh111z"),
  };
}

function factionServer(ns: NS, server: string): Record<string, unknown> {
  const exists = ns.serverExists(server);

  return {
    server,
    known: exists,
    rooted: exists ? ns.hasRootAccess(server) : false,
    requiredHackingLevel: exists ? ns.getServerRequiredHackingLevel(server) : null,
    requiredPorts: exists ? ns.getServerNumPortsRequired(server) : null,
    backdoorInstalled: exists ? ns.getServer(server).backdoorInstalled === true : false,
  };
}

function getCloudServerInfo(ns: NS): Record<string, unknown> {
  const cloudApi = (ns as any).cloud;

  if (!cloudApi || typeof cloudApi.getServerNames !== "function") {
    return {
      available: false,
      reason: "ns.cloud.getServerNames unavailable.",
      servers: [],
    };
  }

  try {
    const names = cloudApi.getServerNames() as string[];

    return {
      available: true,
      count: names.length,
      servers: names.map((name) => {
        const maxRam = ns.getServerMaxRam(name);
        const usedRam = ns.getServerUsedRam(name);

        return {
          name,
          maxRam,
          usedRam,
          freeRam: maxRam - usedRam,
        };
      }),
    };
  } catch (e) {
    return {
      available: false,
      reason: String(e),
      servers: [],
    };
  }
}

function getServerInfo(ns: NS, name: string): ServerSnapshot {
  const server = ns.getServer(name);

  const maxMoney = ns.getServerMaxMoney(name);
  const currentMoney = ns.getServerMoneyAvailable(name);
  const minSecurity = ns.getServerMinSecurityLevel(name);
  const currentSecurity = ns.getServerSecurityLevel(name);
  const maxRam = ns.getServerMaxRam(name);
  const usedRam = ns.getServerUsedRam(name);

  return {
    name,
    neighbors: ns.scan(name),

    rooted: ns.hasRootAccess(name),
    backdoorInstalled: server.backdoorInstalled === true,

    requiredHackingLevel: ns.getServerRequiredHackingLevel(name),
    requiredPorts: ns.getServerNumPortsRequired(name),

    maxMoney,
    currentMoney,
    moneyRatio: maxMoney > 0 ? currentMoney / maxMoney : 0,

    minSecurity,
    currentSecurity,
    securityDelta: currentSecurity - minSecurity,

    maxRam,
    usedRam,
    freeRam: maxRam - usedRam,

    cores: server.cpuCores,

    hackable:
      ns.hasRootAccess(name) &&
      ns.getServerRequiredHackingLevel(name) <= ns.getHackingLevel() &&
      maxMoney > 0,
  };
}

function getSummary(ns: NS, servers: ServerSnapshot[]): Record<string, unknown> {
  const hackableServers = servers.filter((server) => server.hackable);
  const rootedServers = servers.filter((server) => server.rooted);
  const backdooredServers = servers.filter((server) => server.backdoorInstalled);

  const bestMoneyTargets = hackableServers
    .filter((server) => server.maxMoney > 0)
    .sort((a, b) => b.maxMoney - a.maxMoney)
    .slice(0, 10)
    .map((server) => ({
      name: server.name,
      maxMoney: server.maxMoney,
      moneyRatio: server.moneyRatio,
      securityDelta: server.securityDelta,
      requiredHackingLevel: server.requiredHackingLevel,
    }));

  const bestPreparedTargets = hackableServers
    .filter((server) => server.maxMoney > 0)
    .sort((a, b) => scorePreparedTarget(b) - scorePreparedTarget(a))
    .slice(0, 10)
    .map((server) => ({
      name: server.name,
      maxMoney: server.maxMoney,
      moneyRatio: server.moneyRatio,
      securityDelta: server.securityDelta,
      requiredHackingLevel: server.requiredHackingLevel,
    }));

  const nextHackLevelTargets = servers
    .filter((server) => !server.hackable && server.maxMoney > 0)
    .filter((server) => server.requiredHackingLevel > ns.getHackingLevel())
    .sort((a, b) => a.requiredHackingLevel - b.requiredHackingLevel)
    .slice(0, 10)
    .map((server) => ({
      name: server.name,
      requiredHackingLevel: server.requiredHackingLevel,
      maxMoney: server.maxMoney,
      requiredPorts: server.requiredPorts,
    }));

  const nextFactionBackdoors = getFactionBackdoorTargets()
    .filter((item) => ns.serverExists(item.server))
    .map((item) => ({
      faction: item.faction,
      server: item.server,
      rooted: ns.hasRootAccess(item.server),
      backdoorInstalled: ns.getServer(item.server).backdoorInstalled === true,
      requiredHackingLevel: ns.getServerRequiredHackingLevel(item.server),
      hackingLevelMet: ns.getHackingLevel() >= ns.getServerRequiredHackingLevel(item.server),
    }));

  return {
    totalServers: servers.length,
    rootedServers: rootedServers.length,
    hackableServers: hackableServers.length,
    backdooredServers: backdooredServers.map((server) => server.name),

    bestMoneyTargets,
    bestPreparedTargets,
    nextHackLevelTargets,
    nextFactionBackdoors,
  };
}

function getFactionBackdoorTargets(): FactionBackdoorTarget[] {
  return [
    { faction: "NiteSec", server: "avmnite-02h" },
    { faction: "The Black Hand", server: "I.I.I.I" },
    { faction: "BitRunners", server: "run4theh111z" },
  ];
}

function scorePreparedTarget(server: ServerSnapshot): number {
  if (server.maxMoney <= 0) return 0;

  const moneyScore = server.maxMoney * Math.max(server.moneyRatio, 0.01);
  const securityPenalty = Math.max(server.securityDelta + 1, 1);

  return moneyScore / securityPenalty;
}
