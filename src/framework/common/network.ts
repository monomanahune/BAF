import type { NS } from "@ns";

export interface PortOpener {
  file: string;
  run: (server: string) => void;
}

export function getAllServers(ns: NS): string[] {
  const visited = new Set<string>();
  const queue: string[] = ["home"];

  while (queue.length > 0) {
    const server = queue.shift();

    if (!server || visited.has(server)) {
      continue;
    }

    visited.add(server);

    for (const neighbor of ns.scan(server)) {
      if (!visited.has(neighbor)) {
        queue.push(neighbor);
      }
    }
  }

  return [...visited];
}

export function getHackableServers(ns: NS, servers?: string[]): string[] {
  const candidates = servers ?? getAllServers(ns);

  return candidates.filter(
    (server) =>
      ns.getHackingLevel() >= ns.getServerRequiredHackingLevel(server) &&
      ns.getServerMaxMoney(server) > 0
  );
}

export function getRootedServers(ns: NS, servers?: string[]): string[] {
  const candidates = servers ?? getAllServers(ns);

  return candidates.filter((server) => ns.hasRootAccess(server));
}

export function getAvailablePortOpeners(ns: NS): PortOpener[] {
  const results: PortOpener[] = [];

  if (ns.fileExists("BruteSSH.exe", "home")) {
    results.push({
      file: "BruteSSH.exe",
      run: (server: string) => ns.brutessh(server),
    });
  }

  if (ns.fileExists("FTPCrack.exe", "home")) {
    results.push({
      file: "FTPCrack.exe",
      run: (server: string) => ns.ftpcrack(server),
    });
  }

  if (ns.fileExists("relaySMTP.exe", "home")) {
    results.push({
      file: "relaySMTP.exe",
      run: (server: string) => ns.relaysmtp(server),
    });
  }

  if (ns.fileExists("HTTPWorm.exe", "home")) {
    results.push({
      file: "HTTPWorm.exe",
      run: (server: string) => ns.httpworm(server),
    });
  }

  if (ns.fileExists("SQLInject.exe", "home")) {
    results.push({
      file: "SQLInject.exe",
      run: (server: string) => ns.sqlinject(server),
    });
  }

  return results;
}

export function findPath(ns: NS, target: string) : void {
  
  const visited = new Set<string>(["home"]);
  const queue: string[] = ["home"];
  const parents = new Map<string, string>();

  let found = false;

  while (queue.length > 0) {
    const server = queue.shift();
    if (!server) continue;

    if (server === target) {
      found = true;
      break;
    }

    for (const neighbor of ns.scan(server)) {
      if (visited.has(neighbor)) continue;

      visited.add(neighbor);
      parents.set(neighbor, server);
      queue.push(neighbor);
    }
  }

  if (!found) {
    ns.tprint(`Target not found: ${target}`);
    return;
  }

  const path: string[] = [];
  let current = target;

  while (current !== "home") {
    path.push(current);
    const parent = parents.get(current);

    if (!parent) {
      ns.tprint(`Path reconstruction failed for target: ${target}`);
      return;
    }

    current = parent;
  }

  path.reverse();

  ns.tprint(`home -> ${path.join(" -> ")}`);
  ns.tprint(path.map((server) => `connect ${server}`).join("; "));
}

export function getNetworkPath(ns: NS, target: string): readonly string[] | null {
  const visited = new Set<string>(["home"]);
  const queue: string[] = ["home"];
  const parents = new Map<string, string>();

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) continue;
    if (current === target) break;

    for (const neighbor of [...ns.scan(current)].sort((a, b) => a.localeCompare(b))) {
      if (visited.has(neighbor)) continue;
      visited.add(neighbor);
      parents.set(neighbor, current);
      queue.push(neighbor);
    }
  }

  if (!visited.has(target)) return null;
  const path: string[] = [];
  let current = target;
  while (current !== "home") {
    path.push(current);
    const parent = parents.get(current);
    if (!parent) return null;
    current = parent;
  }
  path.reverse();
  return Object.freeze(["home", ...path]);
}
