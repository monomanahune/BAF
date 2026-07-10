import type { NS } from "@ns";
import { getAllServers, getAvailablePortOpeners } from "../common/network";

export function runRootEngine(ns: NS): number {
  const servers = getAllServers(ns);
  const openers = getAvailablePortOpeners(ns);
  const unrootedServers = servers.filter(
    (server) => server !== "home" && !ns.hasRootAccess(server)
  );

  let rootedCount = 0;

  for (const server of unrootedServers) {
    const requiredPorts = ns.getServerNumPortsRequired(server);

    if (openers.length < requiredPorts) {
      ns.tprint(
        `[SKIP] ${server} nécessite ${requiredPorts} ports (disponibles: ${openers.length})`
      );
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
}
