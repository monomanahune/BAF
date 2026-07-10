import type { NS } from "@ns";
import { getRootedServers } from "../framework/common/network";

interface RoleRatio {
  role: "hack" | "grow" | "weaken";
  ratio: number;
}

export async function main(ns: NS): Promise<void> {
  const target = String(ns.args[0] ?? "n00dles");
  const homeReservedRam = Number.isFinite(Number(ns.args[1]))
    ? Number(ns.args[1])
    : 8;

  const script = "farm.js";
  const scriptRam = ns.getScriptRam(script, "home");

  const ratios: RoleRatio[] = [
    { role: "hack", ratio: 0.45 },
    { role: "grow", ratio: 0.35 },
    { role: "weaken", ratio: 0.20 },
  ];

  for (const server of getRootedServers(ns)) {
    if (server !== "home") {
      await ns.scp(script, server, "home");
    }

    ns.kill(script, server);

    const maxRam = ns.getServerMaxRam(server);
    const usedRam = ns.getServerUsedRam(server);
    const freeRam = maxRam - usedRam;

    const reserved = server === "home" ? homeReservedRam : 0;
    const usableRam = Math.max(0, freeRam - reserved);
    const totalThreads = Math.floor(usableRam / scriptRam);

    if (totalThreads <= 0) continue;

    let usedThreads = 0;

    for (const item of ratios) {
      const threads = Math.floor(totalThreads * item.ratio);

      if (threads <= 0) continue;

      ns.exec(script, server, threads, item.role, target);
      usedThreads += threads;
    }

    ns.tprint(
      `${server}: ${usedThreads}/${totalThreads} threads deployed on ${target}`
    );
  }
}
