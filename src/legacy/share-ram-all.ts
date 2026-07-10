import type { NS } from "@ns";
import { getRootedServers } from "../framework/common/network";

export async function main(ns: NS): Promise<void> {
  const homeReservedRam = Number.isFinite(Number(ns.args[0]))
    ? Number(ns.args[0])
    : 32;

  const script = "share-ram-loop.js";

  if (!ns.fileExists(script, "home")) {
    ns.tprint(`[ERROR] ${script} introuvable sur home`);
    return;
  }

  const scriptRam = ns.getScriptRam(script, "home");

  if (scriptRam <= 0) {
    ns.tprint(`[ERROR] RAM invalide pour ${script}`);
    return;
  }

  for (const server of getRootedServers(ns)) {
    await ns.scp(script, server, "home");

    const maxRam = ns.getServerMaxRam(server);
    const usedRam = ns.getServerUsedRam(server);
    const freeRam = maxRam - usedRam;

    const reserved = server === "home" ? homeReservedRam : 0;
    const usableRam = Math.max(0, freeRam - reserved);

    const threads = Math.floor(usableRam / scriptRam);

    ns.tprint(
      `[CHECK] ${server} max=${ns.format.ram(maxRam)} used=${ns.format.ram(usedRam)} usable=${ns.format.ram(usableRam)} threads=${threads}`
    );

    if (threads <= 0) continue;

    const pid = ns.exec(script, server, threads);

    if (pid === 0) {
      ns.tprint(`[WARN] Impossible de lancer ${script} sur ${server}`);
      continue;
    }

    ns.tprint(`[SHARE] ${server} x${threads}`);
  }
}
