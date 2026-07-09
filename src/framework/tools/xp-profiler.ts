import type { NS } from "@ns";
import { getRootedServers } from "../common/network";

interface XpProfile {
  server: string;
  requiredHack: number;
  minSec: number;
  weakenTime: number;
  xpScore: number;
  xpPerSecond: number;
  xpPerRamSecond: number;
}

export async function main(ns: NS): Promise<void> {
  const scriptRam = ns.getScriptRam("farm-xp.js", "home");

  const profiles = getRootedServers(ns)
    .filter((server) => server !== "home")
    .filter((server) => ns.hasRootAccess(server))
    .filter((server) => ns.getServerRequiredHackingLevel(server) <= ns.getHackingLevel())
    .map((server) => profileTarget(ns, server, scriptRam))
    .sort((a, b) => b.xpPerRamSecond - a.xpPerRamSecond);

  ns.tprint("=== XP PROFILER ===");

  for (const p of profiles.slice(0, 20)) {
    ns.tprint(
      `${p.server.padEnd(20)} ` +
        `req=${String(p.requiredHack).padStart(4)} ` +
        `minSec=${p.minSec.toFixed(1).padStart(5)} ` +
        `weaken=${ns.format.time(p.weakenTime).padStart(12)} ` +
        `score=${p.xpScore.toFixed(6)} ` +
        `xp/s=${p.xpPerSecond.toFixed(8)} ` +
        `xp/ram/s=${p.xpPerRamSecond.toFixed(8)}`
    );
  }
}

function profileTarget(ns: NS, server: string, scriptRam: number): XpProfile {
  const weakenTime = ns.getWeakenTime(server);
  const minSec = ns.getServerMinSecurityLevel(server);
  const requiredHack = ns.getServerRequiredHackingLevel(server);
  const playerHack = ns.getHackingLevel();

  const levelRatio = requiredHack / Math.max(playerHack, 1);

  // Même logique que ton score XP actuel, mais normalisée par temps et RAM.
  const xpScore =
    Math.max(levelRatio, 0.05) *
    Math.max(minSec, 1);

  const xpPerSecond = xpScore / Math.max(weakenTime / 1000, 1);
  const xpPerRamSecond = xpPerSecond / Math.max(scriptRam, 1);

  return {
    server,
    requiredHack,
    minSec,
    weakenTime,
    xpScore,
    xpPerSecond,
    xpPerRamSecond,
  };
}
