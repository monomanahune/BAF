import type { NS } from "@ns";
import { getAllServers } from "../framework/common/network";

export async function main(ns: NS): Promise<void> {

  const servers = getAllServers(ns);

  const targets = servers.filter((server) => {
    const hackingLevel = ns.getServerRequiredHackingLevel(server);
    const money = ns.getServerMaxMoney(server);
    const isRoot = ns.hasRootAccess(server);

    return ns.getHackingLevel() >= hackingLevel && money > 0;
  });

ns.tprint(JSON.stringify(targets));

  targets.sort((a, b) => {
    const aDiff = ns.getServerRequiredHackingLevel(a) + ns.getServerNumPortsRequired(a);
    const bDiff = ns.getServerRequiredHackingLevel(b) + ns.getServerNumPortsRequired(b);
    return aDiff - bDiff;
  });

  for (const server of targets) {
    const hackingLevel = ns.getServerRequiredHackingLevel(server);
    const money = ns.getServerMaxMoney(server);
    const ports = ns.getServerNumPortsRequired(server);
    const isRoot = ns.hasRootAccess(server);

    ns.tprint(
      `${server}\t|` +
        ` hack ${ns.format.number(hackingLevel, 2)}\t|` +
        ` money ${ns.format.number(money, 2)}\t|` +
        ` ports ${ports}\t|` +
        ` root ${isRoot}`,
    );
  }
}
