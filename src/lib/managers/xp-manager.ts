import type { NS } from "@ns";
import { getRootedServers } from "../../framework/common/network";

const XP_SCRIPTS = ["farm-xp.js"];

export function ensureXpManager(
  ns: NS,
  target: string,
  homeReservedRam: number
): void {
  const script = "farm-xp.js";

  // Version simple : farm XP uniquement sur home avec une limite prudente.
  const maxRam = ns.getServerMaxRam("home");
  const usedRam = ns.getServerUsedRam("home");
  const scriptRam = ns.getScriptRam(script, "home");

  const usableRam = Math.max(0, maxRam - usedRam - homeReservedRam);
  const threads = Math.floor(usableRam / scriptRam);

  if (threads <= 0) return;

  const alreadyRunning = ns.ps("home").some(
    p => p.filename === script && String(p.args[0]) === target
  );

  if (alreadyRunning) return;

  stopXpEverywhere(ns);

  ns.run(script, threads, target);
}

function stopXpEverywhere(ns: NS): void {
  for (const server of getRootedServers(ns)) {
    for (const process of ns.ps(server)) {
      if (XP_SCRIPTS.includes(process.filename)) {
        ns.kill(process.pid);
      }
    }
  }
}
